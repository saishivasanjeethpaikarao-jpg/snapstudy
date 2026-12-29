// Cloudflare Pages Function: POST /api/explain
//
// Takes a topic, a chunk of text, or an image (plus a language) and returns a
// short step-by-step explanation designed for a whiteboard-style viewer:
//   { topic?, text?, imageBase64?, mimeType?, language?, simpler?, stepHeading? }
//   -> { explanation: { title, language, steps: [...], check } }
//
// Follows the exact same Gemma 4 pattern as functions/api/generate.ts:
// same model chain, header-only key, inline-then-Files-API image handling,
// tolerant JSON parsing with one repair pass, and plain-sentence errors.

type Env = {
  GEMMA_API_KEY?: string;
  GEMMA_MODEL?: string;
  GEMMA_MODEL_PRIMARY?: string;
  GEMMA_MODEL_FALLBACK?: string;
};

const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta';
const UPLOAD_ROOT = 'https://generativelanguage.googleapis.com/upload/v1beta';
const DEFAULT_PRIMARY = 'gemma-4-26b-a4b-it';
const DEFAULT_FALLBACK = 'gemma-4-31b-it';

const ROUNDS = 3;
const BUDGET_MS = 55000;
const ATTEMPT_MS = 25000;

// ---------- types ----------

type VisualKind = 'list' | 'process' | 'comparison' | 'formula' | 'keyword' | 'equation';

type ExplainVisual =
  | { type: 'list' | 'process'; items: string[] }
  | { type: 'comparison'; a: string; b: string; left: string[]; right: string[] }
  | { type: 'formula'; formula: string; note: string }
  | { type: 'keyword'; keyword: string }
  | { type: 'equation'; steps: string[]; note: string };

type ExplainStep = {
  heading: string;
  board: string;
  say: string;
  highlight: string;
  visual: ExplainVisual;
};

type ExplainCheck = {
  question: string;
  options: string[];
  answerIndex: number;
  explanation: string;
};

type Explanation = {
  title: string;
  language: string;
  steps: ExplainStep[];
  check: ExplainCheck;
};

type FailureKind = 'busy' | 'image_not_accepted' | 'key_rejected' | 'unusable' | 'bad_input';

type ResponsePart = { text?: string; thought?: boolean };
type GenerateResponse = {
  candidates?: Array<{ content?: { parts?: ResponsePart[] } }>;
  promptFeedback?: { blockReason?: string };
  error?: { message?: string; status?: string };
};

type TextPart = { text: string };
type InlinePart = { inlineData: { mimeType: string; data: string } };
type FilePart = { file_data: { mime_type: string; file_uri: string } };
type Part = TextPart | InlinePart | FilePart;

class GemmaError extends Error {
  kind: FailureKind;
  detail: string;

  constructor(kind: FailureKind, detail?: string) {
    super(kind);
    this.kind = kind;
    this.detail = detail || '';
  }
}

// ---------- failures, as one sentence and one next action ----------

const MESSAGES: Record<FailureKind, { message: string; next: string; status: number }> = {
  busy: {
    message: 'Gemma is busy right now. Your question is still here.',
    next: 'Tap Try again in a moment.',
    status: 503,
  },
  image_not_accepted: {
    message: 'Gemma would not accept this image.',
    next: 'Try a sharper photo, or export the page as a PNG or JPG and upload that.',
    status: 422,
  },
  key_rejected: {
    message: 'The API key was rejected.',
    next: 'Check GEMMA_API_KEY in the Cloudflare settings and redeploy.',
    status: 401,
  },
  unusable: {
    message: 'The model answered with something we could not read.',
    next: 'Tap Try again to get a fresh explanation.',
    status: 502,
  },
  bad_input: {
    message: 'Add a topic, some text, or a photo first.',
    next: 'Type a short topic or attach an image, then tap Explain.',
    status: 400,
  },
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function failureResponse(error: unknown): Response {
  const kind = ((error as { kind?: FailureKind })?.kind || 'unusable') as FailureKind;
  const entry = MESSAGES[kind] || MESSAGES.unusable;
  const detail = (error as { detail?: string })?.detail;
  console.error('[gemma-explain] ' + kind + ': ' + (detail || String(error)));
  return json({ error: kind, message: entry.message, next: entry.next }, entry.status);
}

// ---------- Gemma client (same pattern as generate.ts) ----------

function models(env: Env): string[] {
  const primary = (env.GEMMA_MODEL_PRIMARY || env.GEMMA_MODEL || DEFAULT_PRIMARY).trim();
  const fallback = (env.GEMMA_MODEL_FALLBACK || DEFAULT_FALLBACK).trim();
  return primary === fallback ? [primary] : [primary, fallback];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoffMs(attempt: number): number {
  return 400 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
}

function roundBackoff(round: number): number {
  return Math.min(600 * Math.pow(2, round), 4000) + Math.floor(Math.random() * 400);
}

function outOfTime(started: number): boolean {
  return Date.now() - started > BUDGET_MS;
}

function classify(status: number, body: GenerateResponse | null): GemmaError {
  const message = (body && body.error && body.error.message) || 'HTTP ' + status;
  const reason = (body && body.error && body.error.status) || '';
  if (status === 401 || status === 403) return new GemmaError('key_rejected', message);
  if (/API key not valid|API_KEY_INVALID|API key expired/i.test(message)) {
    return new GemmaError('key_rejected', message);
  }
  if (status === 429 || status >= 500) return new GemmaError('busy', message);
  if (status === 400 && /INVALID_ARGUMENT/i.test(reason + ' ' + message)) {
    return new GemmaError('image_not_accepted', message);
  }
  if (status === 400) return new GemmaError('image_not_accepted', message);
  return new GemmaError('unusable', message);
}

async function callGenerateContent(options: {
  apiKey: string;
  model: string;
  parts: Part[];
  jsonMode: boolean;
}): Promise<{ status: number; body: GenerateResponse | null }> {
  const url = API_ROOT + '/models/' + encodeURIComponent(options.model) + ':generateContent';

  const generationConfig: Record<string, unknown> = {
    // A lesson plan is a long JSON object and the model also spends tokens
    // thinking; 1600 was used up before the plan was written, so the reply
    // arrived as a single "[".
    maxOutputTokens: 4000,
    thinkingConfig: { thinkingLevel: 'minimal' },
  };
  if (options.jsonMode) generationConfig.responseMimeType = 'application/json';

  // A hung request must not hold the whole lesson open: give this attempt a
  // ceiling, then treat it as busy so the loop can move on and answer.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ATTEMPT_MS);
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': options.apiKey,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: options.parts }],
        generationConfig,
      }),
    });
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw new GemmaError('busy', 'attempt timed out');
    throw error;
  } finally {
    clearTimeout(timer);
  }

  let body: GenerateResponse | null = null;
  try {
    body = (await res.json()) as GenerateResponse;
  } catch {
    body = null;
  }
  return { status: res.status, body };
}

function textFromResponse(body: GenerateResponse | null): string {
  const candidate = body && body.candidates && body.candidates[0];
  if (!candidate || !candidate.content) return '';
  const parts = candidate.content.parts || [];
  return parts
    .filter((part) => typeof part.text === 'string' && part.thought !== true)
    .map((part) => part.text as string)
    .join('')
    .trim();
}

async function generateOnce(options: {
  apiKey: string;
  model: string;
  parts: Part[];
  jsonMode: boolean;
}): Promise<GenerateResponse> {
  let attempt = 0;
  for (;;) {
    const result = await callGenerateContent(options);
    if (result.status === 200) {
      const blocked = result.body && result.body.promptFeedback && result.body.promptFeedback.blockReason;
      if (blocked) throw new GemmaError('unusable', 'blocked: ' + blocked);
      return result.body as GenerateResponse;
    }
    const error = classify(result.status, result.body);
    if (error.kind === 'busy' && attempt < 2) {
      await sleep(backoffMs(attempt));
      attempt += 1;
      continue;
    }
    throw error;
  }
}

function base64ToBytes(base64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(base64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function uploadImageToFilesApi(options: {
  apiKey: string;
  base64: string;
  mimeType: string;
}): Promise<FilePart> {
  const bytes = base64ToBytes(options.base64);

  const startRes = await fetch(UPLOAD_ROOT + '/files?uploadType=resumable', {
    method: 'POST',
    headers: {
      'x-goog-api-key': options.apiKey,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(bytes.length),
      'X-Goog-Upload-Header-Content-Type': options.mimeType,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: 'explain-image' } }),
  });

  const uploadUrl = startRes.headers.get('x-goog-upload-url');
  if (!startRes.ok || !uploadUrl) {
    throw new GemmaError('image_not_accepted', 'upload start failed: HTTP ' + startRes.status);
  }

  const uploadRes = await fetch(uploadUrl, {
    method: 'POST',
    headers: {
      'Content-Length': String(bytes.length),
      'X-Goog-Upload-Offset': '0',
      'X-Goog-Upload-Command': 'upload, finalize',
    },
    body: bytes,
  });

  let uploadBody: { file?: { uri?: string; mimeType?: string } } | null = null;
  try {
    uploadBody = (await uploadRes.json()) as { file?: { uri?: string; mimeType?: string } };
  } catch {
    uploadBody = null;
  }

  const file = uploadBody && uploadBody.file;
  if (!uploadRes.ok || !file || !file.uri) {
    throw new GemmaError('image_not_accepted', 'upload failed: HTTP ' + uploadRes.status);
  }

  return {
    file_data: {
      mime_type: file.mimeType || options.mimeType,
      file_uri: file.uri,
    },
  };
}

async function askWithOptionalImage(options: {
  env: Env;
  apiKey: string;
  base64: string;
  mimeType: string;
  instruction: string;
  jsonMode: boolean;
}): Promise<GenerateResponse> {
  const chain = models(options.env);
  const started = Date.now();
  let lastError: GemmaError = new GemmaError('unusable', 'no attempt made');

  if (!options.base64) {
    for (let round = 0; round < ROUNDS; round++) {
      for (const model of chain) {
        if (outOfTime(started)) throw lastError;
        try {
          return await generateOnce({
            apiKey: options.apiKey,
            model,
            jsonMode: options.jsonMode,
            parts: [{ text: options.instruction }],
          });
        } catch (error) {
          const failure = error as GemmaError;
          lastError = failure;
          if (failure.kind === 'key_rejected') throw failure;
          if (failure.kind === 'busy') await sleep(roundBackoff(round));
        }
      }
    }
    throw lastError;
  }

  for (let round = 0; round < ROUNDS; round++) {
    for (const model of chain) {
      if (outOfTime(started)) throw lastError;
      // Attempt 1: inline image.
      try {
        return await generateOnce({
          apiKey: options.apiKey,
          model,
          jsonMode: options.jsonMode,
          parts: [
            { inlineData: { mimeType: options.mimeType, data: options.base64 } },
            { text: options.instruction },
          ],
        });
      } catch (error) {
        const failure = error as GemmaError;
        lastError = failure;
        if (failure.kind === 'key_rejected') throw failure;
      }

      if (outOfTime(started)) throw lastError;

      // Attempt 2: same model via Files API.
      try {
        const filePart = await uploadImageToFilesApi({
          apiKey: options.apiKey,
          base64: options.base64,
          mimeType: options.mimeType,
        });
        return await generateOnce({
          apiKey: options.apiKey,
          model,
          jsonMode: options.jsonMode,
          parts: [filePart, { text: options.instruction }],
        });
      } catch (error) {
        const failure = error as GemmaError;
        lastError = failure;
        if (failure.kind === 'key_rejected') throw failure;
        if (failure.kind === 'busy') await sleep(roundBackoff(round));
      }
    }
  }

  throw lastError;
}

// ---------- prompts ----------

function languageLabel(code: string): { code: string; instruction: string } {
  const clean = (code || 'en').trim().toLowerCase();
  if (clean === 'hi-en' || clean === 'hinglish') {
    return {
      code: 'hinglish',
      instruction:
        'Write all headings, board notes, spoken sentences, highlight phrases, and quiz text in natural Hinglish (everyday Hindi mixed with English technical terms, written in Roman script only).',
    };
  }
  if (clean === 'hi') {
    return {
      code: 'hi',
      instruction: 'Write all headings, board notes, spoken sentences, highlight phrases, and quiz text in simple Hindi.',
    };
  }
  return {
    code: 'en',
    instruction: 'Write in plain, clear, friendly English.',
  };
}

function buildExplainInstruction(options: {
  topic: string;
  text: string;
  hasImage: boolean;
  language: string;
  simpler: boolean;
  stepHeading: string;
}): string {
  const lang = languageLabel(options.language);
  const sourceBlock = options.hasImage
    ? 'Look at the attached photo of a study page, slide, or problem.'
    : options.text
      ? 'Study material:\n"""\n' + options.text.slice(0, 8000) + '\n"""'
      : 'Topic to teach:\n"""\n' + options.topic.slice(0, 400) + '\n"""';

  const modeNote = options.simpler
    ? 'The learner felt stuck on "' +
      (options.stepHeading || options.topic || 'this idea') +
      '". Explain it a completely different way using one simple everyday analogy, like drawing on a whiteboard for a friend.'
    : 'Plan a short whiteboard lesson that moves one small idea at a time — hook, core mechanism, concrete example, and takeaway — with zero fluff.';

  return [
    'You are a warm, sharp tutor teaching step by step on a whiteboard.',
    modeNote,
    lang.instruction,
    options.topic && options.hasImage ? 'Learner focus: "' + options.topic.slice(0, 240) + '".' : '',
    'Return JSON only, matching exactly this shape:',
    '{"title":"short title, max 50 chars","steps":[{"heading":"3-5 word board title","board":"short phrase drawn on board, max 90 chars","say":"1-2 short spoken sentences, max 190 chars","highlight":"2-5 word key takeaway","visual":{"type":"process","items":["step 1","step 2","step 3"]}}],"check":{"question":"one check question","options":["a","b","c","d"],"answerIndex":0,"explanation":"one short sentence"}}',
    'Rules:',
    '- Return 3 to 4 crisp steps (3 if explaining another way).',
    '- Each step teaches exactly ONE idea in plain spoken teacher language.',
    '- Keep strings concise: heading max 5 words, board max 75 chars, say max 165 chars.',
    '- No markdown, no emoji, no numbered prefixes like "1." inside headings or say.',
    '- Every step needs a visual object; vary types across steps (do not repeat the same type every step):',
    '  {"type":"process","items":["2-4 short steps in order"]}',
    '  {"type":"list","items":["2-4 short points"]}',
    '  {"type":"comparison","a":"left label","b":"right label","left":["1-3 short items"],"right":["1-3 short items"]}',
    '  {"type":"formula","formula":"short formula","note":"plain meaning"}',
    '  {"type":"equation","steps":["step 1","step 2","step 3"],"note":"short note"}',
    '  {"type":"keyword","keyword":"one core term"}',
    '- End with exactly 1 check question, 4 options, 0-based answerIndex, and a 1-sentence explanation.',
    '- Stay accurate to the image or text if one was provided.',
    '',
    sourceBlock,
  ]
    .filter(Boolean)
    .join('\n');
}

const REPAIR_INSTRUCTION =
  'The text below was meant to be a JSON object and it is not valid JSON. ' +
  'Return only valid JSON with no prose, no code fences, and no extra keys. ' +
  'Shape: {"title":"...","steps":[{"heading":"...","board":"...","say":"...","highlight":"...","visual":{"type":"process","items":["...","..."]}}],"check":{"question":"...","options":["...","...","...","..."],"answerIndex":0,"explanation":"..."}}';

// ---------- tolerant JSON parsing (same pattern as generate.ts) ----------

function repairJsonText(text: string): string {
  let out = text;
  out = out.replace(/,\s*([}\]])/g, '$1');
  out = out.replace(/"(?:[^"\\]|\\.)*"/g, (match) =>
    match.replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')
  );
  return out;
}

function firstBalanced(text: string): string | null {
  const start = text.search(/[\[{]/);
  if (start === -1) return null;
  const stack: string[] = [];
  let inString = false;
  let escaped = false;
  for (let i = start; i < text.length; i++) {
    const ch = text[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') stack.push(ch);
    else if (ch === '}' || ch === ']') {
      stack.pop();
      if (!stack.length) return text.slice(start, i + 1);
    }
  }
  if (stack.length) {
    const tail = repairJsonText(text.slice(start)) + (inString ? '"' : '');
    return tail + stack.reverse().map((c) => (c === '{' ? '}' : ']')).join('');
  }
  return null;
}

function parseJsonLoose(raw: string): unknown {
  let text = (raw || '').trim();
  if (!text) return null;

  const fence = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fence && fence[1]) text = fence[1].trim();

  const block = firstBalanced(text);
  if (!block) return null;

  for (const candidate of [block, repairJsonText(block)]) {
    try {
      const parsed = JSON.parse(candidate);
      // Gemma sometimes wraps the whole answer in a one-item array; take the
      // object inside so the shape check sees the explanation it expects.
      if (Array.isArray(parsed)) {
        const objs = parsed.filter((item) => item && typeof item === 'object' && !Array.isArray(item)) as Record<string, unknown>[];
        // The validator wants the lesson object itself, so hand back the inner
        // object rather than wrapping it again.
        const withExpl = objs.find((item) => 'explanation' in item) as { explanation?: unknown } | undefined;
        if (withExpl && withExpl.explanation) return withExpl.explanation;
        // The usual shape is [{"title":"...","steps":[...]}].
        const withSteps = objs.find((item) => 'steps' in item);
        if (withSteps) return withSteps;
        if (objs.length) return objs[0];
      }
      return parsed;
    } catch {
      // try repaired candidate
    }
  }
  return null;
}

// ---------- shape checks ----------

const VIS_TYPES: VisualKind[] = ['list', 'process', 'comparison', 'formula', 'keyword', 'equation'];

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function cleanString(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

function cleanList(value: unknown, max: number, itemMax: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => cleanString(item, itemMax))
    .filter(Boolean)
    .slice(0, max);
}

function sanitizeVisual(raw: unknown, fallbackKeyword: string): ExplainVisual {
  const vis = asRecord(raw);
  const type = vis ? (cleanString(vis.type, 20).toLowerCase() as VisualKind) : 'keyword';

  if (vis && VIS_TYPES.indexOf(type) !== -1) {
    if (type === 'list' || type === 'process') {
      const items = cleanList(vis.items, 4, 72);
      if (items.length >= 2) return { type, items };
    }
    if (type === 'comparison') {
      const left = cleanList(vis.left, 3, 60);
      const right = cleanList(vis.right, 3, 60);
      if (left.length && right.length) {
        return {
          type,
          a: cleanString(vis.a, 24) || 'Before',
          b: cleanString(vis.b, 24) || 'After',
          left,
          right,
        };
      }
    }
    if (type === 'formula') {
      const formula = cleanString(vis.formula, 90);
      if (formula) return { type, formula, note: cleanString(vis.note, 80) };
    }
    if (type === 'equation') {
      const steps = cleanList(vis.steps, 4, 80);
      if (steps.length) return { type, steps, note: cleanString(vis.note, 80) };
    }
    if (type === 'keyword') {
      const keyword = cleanString(vis.keyword, 50);
      if (keyword) return { type, keyword };
    }
  }

  return { type: 'keyword', keyword: cleanString(fallbackKeyword, 50) || 'Key idea' };
}

function normalizeAnswerIndex(item: Record<string, unknown>, options: string[]): number {
  const raw = item.answerIndex !== undefined ? item.answerIndex : item.answer;
  if (typeof raw === 'string' && /^[A-Da-d]$/.test(raw.trim())) {
    return raw.trim().toUpperCase().charCodeAt(0) - 65;
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const n = Number(raw.trim());
    return n >= options.length && n <= options.length ? n - 1 : n;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const n = Math.trunc(raw);
    return n >= options.length && n <= options.length ? n - 1 : n;
  }
  return 0;
}

function validateExplanation(raw: unknown, language: string): { ok: true; value: Explanation } | { ok: false; problems: string[] } {
  const record = asRecord(raw);
  if (!record) return { ok: false, problems: ['not an object'] };

  const title = cleanString(record.title, 60) || 'Step-by-step lesson';
  const rawSteps = Array.isArray(record.steps) ? record.steps : [];
  const steps: ExplainStep[] = [];

  for (const entry of rawSteps) {
    const step = asRecord(entry);
    if (!step) continue;
    const heading = cleanString(step.heading !== undefined ? step.heading : step.title, 60);
    const say = cleanString(step.say !== undefined ? step.say : step.caption, 240);
    const board = cleanString(step.board !== undefined ? step.board : heading, 110);
    const highlight = cleanString(step.highlight, 48) || heading;
    if (!heading && !say) continue;
    steps.push({
      heading: heading || 'Next step',
      board: board || heading || say.slice(0, 80),
      say: say || board,
      highlight,
      visual: sanitizeVisual(step.visual, highlight || heading),
    });
    if (steps.length >= 6) break;
  }

  if (steps.length < 2) {
    return { ok: false, problems: ['needs at least 2 steps, got ' + steps.length] };
  }

  const rawCheck = asRecord(record.check);
  const checkOptions = rawCheck ? cleanList(rawCheck.options, 4, 100) : [];
  const checkQuestion = rawCheck ? cleanString(rawCheck.question, 180) : '';
  const hasValidCheck = rawCheck && checkQuestion && checkOptions.length === 4;

  const check: ExplainCheck = hasValidCheck
    ? {
        question: checkQuestion,
        options: checkOptions,
        answerIndex: Math.min(Math.max(normalizeAnswerIndex(rawCheck, checkOptions), 0), 3),
        explanation: cleanString(rawCheck.explanation, 200) || 'Look back at the highlighted board step.',
      }
    : {
        question: 'Which idea did the lesson focus on most?',
        options: [
          steps[0].heading,
          steps[steps.length - 1].highlight,
          'Unrelated guess',
          'Skip this step',
        ].slice(0, 4),
        answerIndex: 1,
        explanation: steps[steps.length - 1].say,
      };

  return {
    ok: true,
    value: {
      title,
      language: languageLabel(language).code,
      steps,
      check,
    },
  };
}

// ---------- demo fixture when no key is set ----------

function fixtureExplanation(topic: string, language: string): Explanation {
  const label = cleanString(topic, 40) || 'Why seasons happen';
  return {
    title: label,
    language: languageLabel(language).code,
    steps: [
      {
        heading: 'Not distance',
        board: 'Tilt matters more than distance from the Sun.',
        say: 'Most people think summer happens when Earth is closer to the Sun. Actually, our planet is tilted.',
        highlight: 'Tilt matters more',
        visual: {
          type: 'comparison',
          a: 'Common guess',
          b: 'Real reason',
          left: ['Closer to Sun'],
          right: ['23.5 deg tilt'],
        },
      },
      {
        heading: 'Torchlight test',
        board: 'A straight beam heats one spot. A slanted beam spreads wide.',
        say: 'Shine a torch straight down and the light stays tight and bright. Tilt it, and the same light spreads wide.',
        highlight: 'spreads wide',
        visual: {
          type: 'process',
          items: ['Straight beam', 'Tighter energy', 'Warmer ground'],
        },
      },
      {
        heading: 'June tilt',
        board: 'In June, the northern half leans into direct sunlight.',
        say: 'Around June, the northern half leans into the Sun, so sunlight hits straight on and days stay warmer.',
        highlight: 'direct sunlight',
        visual: {
          type: 'keyword',
          keyword: 'Summer in June',
        },
      },
      {
        heading: 'Flip it',
        board: 'Six months later, the two halves swap opposite seasons.',
        say: 'As Earth orbits, the tilt points the other way. Now the south leans in while the north cools down.',
        highlight: 'opposite seasons',
        visual: {
          type: 'list',
          items: ['June: north leans in', 'December: south leans in', 'Equator stays warm'],
        },
      },
    ],
    check: {
      question: 'Why does the northern hemisphere feel warmer in June?',
      options: [
        'Earth moves much closer to the Sun',
        'It tilts toward direct sunlight',
        'The Moon reflects extra heat',
        'Earth stops spinning briefly',
      ],
      answerIndex: 1,
      explanation: 'Tilting toward the Sun concentrates sunlight onto a smaller area, making it warmer.',
    },
  };
}

// ---------- handler ----------

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;

  let payload: {
    topic?: string;
    text?: string;
    imageBase64?: string;
    mimeType?: string;
    language?: string;
    simpler?: boolean;
    stepHeading?: string;
  } | null = null;

  try {
    payload = (await request.json()) as {
      topic?: string;
      text?: string;
      imageBase64?: string;
      mimeType?: string;
      language?: string;
      simpler?: boolean;
      stepHeading?: string;
    };
  } catch {
    payload = null;
  }

  const topic = String((payload && payload.topic) || '').trim();
  const text = String((payload && payload.text) || '').trim();
  const base64 = String((payload && payload.imageBase64) || '').replace(/^data:[^,]*,/, '').trim();
  const mimeType = String((payload && payload.mimeType) || 'image/jpeg').trim();
  const language = String((payload && payload.language) || 'en').trim();
  const simpler = Boolean(payload && payload.simpler);
  const stepHeading = String((payload && payload.stepHeading) || '').trim();

  if (!topic && !text && !base64) {
    return failureResponse(new GemmaError('bad_input', 'empty payload'));
  }

  const apiKey = (env.GEMMA_API_KEY || '').trim();
  if (!apiKey) {
    return json({ mock: true, explanation: fixtureExplanation(topic || text.slice(0, 40), language) });
  }

  try {
    const instruction = buildExplainInstruction({
      topic,
      text,
      hasImage: Boolean(base64),
      language,
      simpler,
      stepHeading,
    });

    const first = await askWithOptionalImage({
      env,
      apiKey,
      base64,
      mimeType,
      instruction,
      jsonMode: true,
    });

    const firstRaw = textFromResponse(first);
    let parsed = parseJsonLoose(firstRaw);
    let checked = parsed ? validateExplanation(parsed, language) : { ok: false as const, problems: ['not JSON'] };

    if (!checked.ok) {
      const cand = (first as { candidates?: Array<{ finishReason?: string; content?: { parts?: Array<{ thought?: boolean; text?: string }> } }> }).candidates?.[0];
      const parts = (cand && cand.content && cand.content.parts) || [];
      console.error('[gemma-explain] unreadable: ' + checked.problems.join('; ') + ' | finish: ' + (cand && cand.finishReason) + ' | parts: ' + parts.map((x) => (x.thought ? 'thought:' : 'text:') + String(x.text || '').length).join(',') + ' | raw: ' + JSON.stringify(firstRaw.slice(0, 600)));
      const repair = await askWithOptionalImage({
        env,
        apiKey,
        base64: '',
        mimeType: '',
        jsonMode: true,
        instruction: REPAIR_INSTRUCTION + '\n\nText to fix:\n' + firstRaw.slice(0, 6000),
      });
      parsed = parseJsonLoose(textFromResponse(repair));
      checked = parsed ? validateExplanation(parsed, language) : { ok: false as const, problems: ['not JSON'] };
      if (!checked.ok) {
        throw new GemmaError('unusable', 'repair failed: ' + checked.problems.join('; '));
      }
    }

    return json({ explanation: checked.value });
  } catch (error) {
    return failureResponse(error);
  }
}
