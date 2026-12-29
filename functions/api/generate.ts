import { take, clientIp, limited } from './_limit';
import { verify as verifySession } from './session';
// Cloudflare Pages Function: POST /api/generate
//
// Two modes, one endpoint, so the browser has a single place to talk to:
//   { mode: "extract", imageBase64, mimeType }  ->  { text }        image read as plain text
//   { mode: "reel", text }                      ->  { reel }        five cards + one quiz question
//
// The key is read from env.GEMMA_API_KEY (set in the Cloudflare dashboard, or in
// .dev.vars for local runs). It never leaves the server and never appears in a URL.

type Env = {
  NVIDIA_API_KEY?: string;
  NVIDIA_MODEL?: string;
  SS_TOKEN_SECRET?: string;
  SNAPSTUDY_DB?: unknown;
  DB?: unknown;
  GEMMA_API_KEY?: string;
  GEMMA_MODEL_PRIMARY?: string;
  GEMMA_MODEL_FALLBACK?: string;
};

const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta';
const UPLOAD_ROOT = 'https://generativelanguage.googleapis.com/upload/v1beta';
const DEFAULT_PRIMARY = 'gemma-4-26b-a4b-it';
const DEFAULT_FALLBACK = 'gemma-4-31b-it';

// ---------- types ----------

type Card = { title: string; caption: string };
type QuizQuestion = { question: string; options: string[]; answerIndex: number; explanation: string };
type Reel = { title: string; cards: Card[]; quiz: QuizQuestion[] };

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
    message: 'Gemma is busy right now. Your page is still here.',
    next: 'Tap Generate again in a moment.',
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
    next: 'Tap Generate again to get a fresh answer.',
    status: 502,
  },
  bad_input: {
    message: 'That page came through empty.',
    next: 'Pick the image again.',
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
  // The detail goes to the Cloudflare log, never to the screen.
  console.error('[gemma] ' + kind + ': ' + (detail || String(error)));
  return json({ error: kind, message: entry.message, next: entry.next }, entry.status);
}

// ---------- Gemma client ----------

function models(env: Env): string[] {
  const primary = (env.GEMMA_MODEL_PRIMARY || DEFAULT_PRIMARY).trim();
  const fallback = (env.GEMMA_MODEL_FALLBACK || DEFAULT_FALLBACK).trim();
  return primary === fallback ? [primary] : [primary, fallback];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Short exponential backoff with jitter: about 400ms, then about 900ms.
function backoffMs(attempt: number): number {
  return 400 * Math.pow(2, attempt) + Math.floor(Math.random() * 250);
}

function classify(status: number, body: GenerateResponse | null): GemmaError {
  const message = (body && body.error && body.error.message) || 'HTTP ' + status;
  const reason = (body && body.error && body.error.status) || '';
  if (status === 401 || status === 403) return new GemmaError('key_rejected', message);
  // Google reports a bad key as 400, so check the message before the image cases.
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
  maxOutputTokens?: number;
  attemptMs?: number;
}): Promise<{ status: number; body: GenerateResponse | null }> {
  const url = API_ROOT + '/models/' + encodeURIComponent(options.model) + ':generateContent';

  const generationConfig: Record<string, unknown> = {
    maxOutputTokens: options.maxOutputTokens || 1600,
    thinkingConfig: { thinkingLevel: 'minimal' },
  };
  if (options.jsonMode) generationConfig.responseMimeType = 'application/json';

  // A slow model must not hold the whole request open: give this attempt 30
  // seconds, then treat it as busy and let the caller try the next model.
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.attemptMs || ATTEMPT_MS);
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      signal: controller.signal,
      headers: {
        'Content-Type': 'application/json',
        // The key travels in the header only. Never in the URL.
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
  } catch (error) {
    body = null;
  }
  return { status: res.status, body };
}

// Keep only real answer text. Parts flagged thought:true are the model's own
// reasoning and must never reach the screen or the JSON parser.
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

// 429 / 5xx: retry the same model twice, then let the caller fail over.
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

function base64ToBytes(base64: string): Uint8Array {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

// Uploads the image with the Files API and returns a file reference part.
// Used only when an inline image is rejected with 400 INVALID_ARGUMENT.
async function uploadImageToFilesApi(options: {
  apiKey: string;
  base64: string;
  mimeType: string;
}): Promise<FilePart> {
  const bytes = base64ToBytes(options.base64);

  const startRes = await fetch(UPLOAD_ROOT + '/files?uploadType=resumable', {
    signal: AbortSignal.timeout(20_000),
    method: 'POST',
    headers: {
      'x-goog-api-key': options.apiKey,
      'X-Goog-Upload-Protocol': 'resumable',
      'X-Goog-Upload-Command': 'start',
      'X-Goog-Upload-Header-Content-Length': String(bytes.length),
      'X-Goog-Upload-Header-Content-Type': options.mimeType,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ file: { display_name: 'page-image' } }),
  });

  const uploadUrl = startRes.headers.get('x-goog-upload-url');
  if (!startRes.ok || !uploadUrl) {
    throw new GemmaError('image_not_accepted', 'upload start failed: HTTP ' + startRes.status);
  }

  const uploadRes = await fetch(uploadUrl, {
    signal: AbortSignal.timeout(30_000),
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
  } catch (error) {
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

// Image request: inline first, then the Files API, then the failover model.
async function askAboutImage(options: {
  env: Env;
  apiKey: string;
  base64: string;
  mimeType: string;
  instruction: string;
}): Promise<GenerateResponse> {
  const chain = models(options.env);
  const started = Date.now();
  let lastError: GemmaError = new GemmaError('unusable', 'no attempt made');

  for (let round = 0; round < ROUNDS; round++) {
  for (const model of chain) {
    if (outOfTime(started)) throw lastError;
    // Attempt 1: the image inline in the request body.
    try {
      return await generateOnce({
        apiKey: options.apiKey,
        model,
        jsonMode: false,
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

    // Attempt 2: the same model, image uploaded through the Files API.
    try {
      const filePart = await uploadImageToFilesApi({
        apiKey: options.apiKey,
        base64: options.base64,
        mimeType: options.mimeType,
      });
      return await generateOnce({
        apiKey: options.apiKey,
        model,
        jsonMode: false,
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

// Every Gemma model this deployment knows, tried in order, round after round,
// until the budget runs out. Gemma 4 returns 503 "high demand" in bursts, so a
// single pass over the models is not enough to ride one out.
const ROUNDS = 6;
const BUDGET_MS = 45000;
const ATTEMPT_MS = 30000;

function roundBackoff(round: number): number {
  return Math.min(600 * Math.pow(2, round), 4000) + Math.floor(Math.random() * 400);
}

function outOfTime(started: number, budgetMs?: number): boolean {
  return Date.now() - started > (budgetMs || BUDGET_MS);
}

// Text request with model failover.
// The last link in the chain: NVIDIA NIM speaks the OpenAI chat shape, so its
// answer is reshaped into the same GenerateResponse the Gemma path returns.
// Inactive until NVIDIA_API_KEY exists on the deployment.
const NIM_URL = 'https://integrate.api.nvidia.com/v1/chat/completions';
const NIM_DEFAULT_MODEL = 'meta/llama-3.3-70b-instruct';

async function nimOnce(options: {
  env: Env;
  instruction: string;
  jsonMode: boolean;
  maxOutputTokens?: number;
  attemptMs?: number;
}): Promise<GenerateResponse> {
  const key = (options.env.NVIDIA_API_KEY || '').trim();
  if (!key) throw new GemmaError('unavailable', 'no NVIDIA key');
  const model = (options.env.NVIDIA_MODEL || NIM_DEFAULT_MODEL).trim();
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), options.attemptMs || ATTEMPT_MS);
  try {
    const res = await fetch(NIM_URL, {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + key },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: options.instruction }],
        temperature: 0.6,
        max_tokens: options.maxOutputTokens || 1200,
        ...(options.jsonMode ? { response_format: { type: 'json_object' } } : {}),
      }),
    });
    if (res.status === 429) throw new GemmaError('busy', 'nvidia busy');
    if (res.status === 401 || res.status === 403) throw new GemmaError('key_rejected', 'nvidia key rejected');
    if (!res.ok) throw new GemmaError('unavailable', 'nvidia ' + res.status);
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const text = body && body.choices && body.choices[0] && body.choices[0].message ? body.choices[0].message.content || '' : '';
    if (!text.trim()) throw new GemmaError('unusable', 'nvidia empty');
    return { candidates: [{ content: { parts: [{ text }] } }] };
  } catch (error) {
    if ((error as Error).name === 'AbortError') throw new GemmaError('busy', 'nvidia timeout');
    throw error;
  } finally {
    clearTimeout(timer);
  }
}

async function askText(options: {
  env: Env;
  apiKey: string;
  instruction: string;
  jsonMode: boolean;
  maxOutputTokens?: number;
  budgetMs?: number;
  attemptMs?: number;
}): Promise<GenerateResponse> {
  const chain = models(options.env);
  const started = Date.now();
  let lastError: GemmaError = new GemmaError('unusable', 'no attempt made');

  for (let round = 0; round < ROUNDS; round++) {
    for (const model of chain) {
      if (outOfTime(started, options.budgetMs)) throw lastError;
      try {
        return await generateOnce({
          apiKey: options.apiKey,
          model,
          jsonMode: options.jsonMode,
          maxOutputTokens: options.maxOutputTokens,
          attemptMs: options.attemptMs,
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

  // Gemma is out of patience for this request: hand the same prompt to NIM.
  if ((options.env.NVIDIA_API_KEY || '').trim()) {
    try {
      return await nimOnce({
        env: options.env,
        instruction: options.instruction,
        jsonMode: options.jsonMode,
        maxOutputTokens: options.maxOutputTokens,
        attemptMs: options.attemptMs,
      });
    } catch (error) {
      const failure = error as GemmaError;
      if (failure.kind !== 'unusable') lastError = failure;
    }
  }

  throw lastError;
}

// ---------- prompts ----------

const EXTRACT_INSTRUCTION = [
  'You are reading a photo of a study page: a slide, a textbook page, or a page of notes.',
  'Write out what the page teaches as plain text, in the order it appears.',
  'Include the headings, the key terms, any formulas, and any diagram labels you can read.',
  'Only use what is actually visible in the image. Do not add outside facts and do not explain anything.',
  'If part of the page is unreadable, write [unclear] there.',
  'Answer with the plain text only. No JSON, no markdown, no preamble.',
].join(' ');

function reelInstruction(text: string, kind: 'text' | 'topic' = 'text'): string {
  return [
    'You are making a short teaching reel from the study text below.',
    'Return JSON only, with exactly this shape:',
    '{"title":"short title, max 60 characters","cards":[{"title":"3-6 word heading","caption":"1-2 sentences, max 220 characters"}],"quiz":[{"question":"one question","options":["option 1","option 2","option 3","option 4"],"answerIndex":0,"explanation":"one sentence"}]}',
    'First pick one style that fits this ' + (kind === 'text' ? 'material' : 'topic') + ', and put it in the "style" key:',
    '- "whiteboard_sketch": the idea drawn step by step. Use for processes, mechanisms, cycles. Hook: the thing happening right now. Cards: what happens first, then the mechanism, then why it matters.',
    '- "documentary": a real story with cause and effect. Use for history, discoveries, biology. Hook: the moment something changed. Cards: the situation, the turning point, the consequence.',
    '- "analogy_first": hang the idea on an everyday object the student already knows. Use for abstract ideas. Hook: the everyday object doing the same job. Cards: the object, how it maps, where the analogy stops.',
    '- "misconception": state the wrong belief students hold, then take it apart. Use for maths, physics and common traps. Hook: "Almost everyone thinks ...". Cards: the wrong belief, why it feels right, what actually happens.',
    '- "exam_drill": definition, formula, the trap, then one worked step. Use for programming and formulas. Hook: the question that looks easy and is not. Cards: the definition in one line, the formula, the trap.',
    'Return "style" as the first key, spelled exactly as one of those five ids.',
    'Every card also carries "drawing": an array of simple shapes on a 0-100 by 0-100 canvas that draws the card idea. Use only these ops:',
    '  {"op":"line","x1":10,"y1":50,"x2":90,"y2":50}  {"op":"arrow","x1":10,"y1":30,"x2":60,"y2":30}',
    '  {"op":"poly","pts":[[10,80],[50,20],[90,80]],"closed":false}  {"op":"circle","x":50,"y":50,"r":18,"fill":false}',
    '  {"op":"rect","x":20,"y":30,"w":30,"h":40,"fill":false}  {"op":"arc","x":50,"y":50,"r":30,"a0":0,"a1":180}',
    '  {"op":"text","x":50,"y":12,"t":"short label"}',
    '- At most 40 shapes and 12 labels. Labels are under five words. Every coordinate is between 0 and 100.',
    '- Draw the subject, not decoration. A circuit: a loop with a battery symbol and a bulb. A maths function: two axes with the curve. A molecule: labelled circles joined by bonds. A free-body diagram: a box with labelled force arrows. A timeline or map: a line with marked points and labels.',
    '- Always include at least one text label so the drawing says what it shows.',
    '- A drawing needs 6 to 20 shapes. One circle and one word is not a drawing of the idea.',
    '- Circuit: four lines forming a closed loop, a battery as two short parallel lines across one side, a bulb as a circle on the loop, and a text label beside each.',
    '- Maths function: a horizontal axis and a vertical axis as arrows, then the curve as a poly of five or more points, with the formula as a text label.',
    '- Molecule: a circle per atom with a text label, and a line per bond.',
    '- Free-body diagram: a rect for the body, one arrow per force, a text label at each arrow head.',
    '- Process: three or more shapes joined by arrows, each shape labelled.',
    '- History or map idea: a line with three to five circles on it and a label under each point.',
    'How to write the cards:',
    '- exactly 3 cards.',
    '- Card 1 is the HOOK: a question or a surprising claim. Never a definition.',
    '- One idea per card, never two.',
    '- Each card needs something concrete: a metaphor, an analogy, or a real-world example a student would recognise.',
    '- Short sentences, plain student language, no textbook phrasing, and never a rewording of the source text.',
    '- Each caption is understandable on its own when spoken aloud.',
    '- Plain, simple English. No markdown, no emoji, no numbering inside the captions.',
    '- Exactly one quiz question with exactly 4 options. answerIndex is 0-based and points at the correct option.',
    '- The quiz tests the single core idea, not trivia. The explanation is one sentence saying why the tempting wrong answer is tempting.',
    '- Use only the facts in the text below.',
    '',
    'Study text:',
    '"""',
    text,
    '"""',
  ].join('\n');
}

const REPAIR_INSTRUCTION =
  'The text below was meant to be a JSON object and it is not valid JSON. ' +
  'Return only JSON. No prose, no code fences, no explanation, no extra keys. ' +
  'Shape: {"title":"...","cards":[{"title":"...","caption":"..."}],"quiz":[{"question":"...","options":["...","...","...","..."],"answerIndex":0,"explanation":"..."}]}';

// ---------- JSON parsing and shape checks ----------

// Strips code fences and any prose around the object, then parses. Gemma
// sometimes wraps JSON in prose, leaves a trailing comma, puts a real newline
// inside a string, or answers with a bare array, so none of that may fail the
// whole reel.
function repairJsonText(text: string): string {
  let out = text;
  out = out.replace(/,\s*([}\]])/g, '$1');
  out = out.replace(/"(?:[^"\\]|\\.)*"/g, (match) =>
    match.replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')
  );
  return out;
}

// Returns the first balanced {...} or [...] block, respecting strings.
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
      if (Array.isArray(parsed)) {
        // Gemma sometimes wraps the whole answer in a one-item array:
        // [{"style":"...","cards":[...],"quiz":[...]}]. Take the object inside.
        const wrapper = parsed.find(
          (item) => item && typeof item === 'object' && !Array.isArray(item) && 'cards' in (item as Record<string, unknown>)
        );
        if (wrapper) return wrapper;
        return { cards: parsed };
      }
      return parsed;
    } catch (error) {
      /* try the repaired version next */
    }
  }
  return null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function cleanString(value: unknown, max: number): string {
  if (typeof value !== 'string') return '';
  return value.replace(/\s+/g, ' ').trim().slice(0, max);
}

function normalizeAnswerIndex(question: Record<string, unknown>, options: string[]): number {
  const raw = question.answerIndex;
  if (typeof raw === 'string' && /^[A-Da-d]$/.test(raw.trim())) {
    return raw.trim().toUpperCase().charCodeAt(0) - 65;
  }
  if (typeof raw === 'string' && /^\d+$/.test(raw.trim())) {
    const value = Number(raw.trim());
    return value > 3 && value <= 4 ? value - 1 : value;
  }
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    // A 1-based answer slipping through is common; 4 can only mean the last option.
    return raw > 3 && raw <= 4 ? raw - 1 : raw;
  }
  const answerText = question.answer;
  if (typeof answerText === 'string') {
    const found = options.findIndex(
      (option) => option.toLowerCase() === answerText.trim().toLowerCase()
    );
    if (found !== -1) return found;
  }
  return -1;
}

type ValidationResult = { ok: true; value: Reel } | { ok: false; problems: string[] };

function validateReel(raw: unknown): ValidationResult {
  const record = asRecord(raw);
  if (!record) return { ok: false, problems: ['not an object'] };

  const problems: string[] = [];
  const title = cleanString(record.title, 80);

  const cards: Card[] = [];
  if (Array.isArray(record.cards)) {
    for (const entry of record.cards) {
      const card = asRecord(entry);
      if (!card) continue;
      const caption = cleanString(card.caption !== undefined ? card.caption : card.text, 320);
      if (!caption) continue;
      cards.push({ title: cleanString(card.title, 60), caption });
    }
  }
  // Keep three cards even when the model writes more, and always keep the
  // closing card: a reel that ends on a dropped takeaway is worse than one
  // that skips a middle beat.
  if (cards.length > 3) {
    const first = cards[0];
    const middle = cards[Math.floor(cards.length / 2)];
    const last = cards[cards.length - 1];
    cards.length = 0;
    cards.push(first, middle, last);
  }
  for (const card of cards) {
    if (card.script.length > 300) card.script = card.script.slice(0, 297).replace(/[\s,.;]+$/, '') + '.';
    const vis = card.vis as Record<string, unknown> | undefined;
    if (vis && Array.isArray(vis.items) && vis.items.length > 3) vis.items = vis.items.slice(0, 3);
  }
  if (cards.length < 2) problems.push('needs at least 2 usable cards, got ' + cards.length);
  if (cards.length > 7) cards.length = 7;

  const questions: QuizQuestion[] = [];
  const rawQuiz = Array.isArray(record.quiz) ? record.quiz : record.quiz ? [record.quiz] : [];
  for (const entry of rawQuiz) {
    const item = asRecord(entry);
    if (!item) continue;
    const question = cleanString(item.question, 220);
    const options = (Array.isArray(item.options) ? item.options : [])
      .map((option) => cleanString(option, 140))
      .filter(Boolean);
    const answerIndex = normalizeAnswerIndex(item, options);
    const explanation = cleanString(item.explanation, 220);
    if (!question || options.length !== 4) continue;
    if (answerIndex < 0 || answerIndex > 3) continue;
    questions.push({ question, options, answerIndex, explanation });
  }
  if (questions.length < 1) {
    problems.push('needs one quiz question with 4 options and a valid answerIndex');
  }

  if (problems.length > 0) return { ok: false, problems };

  // Keep it to a single question, which is what the screen shows.
  return {
    ok: true,
    value: { title: title || 'Quick lesson', cards, quiz: [questions[0]] },
  };
}

// ---------- demo fixture, only when no key is set ----------

const FIXTURE_TEXT = [
  'Photosynthesis. Green plants make their own food.',
  'Chlorophyll in the chloroplast traps sunlight.',
  'Water rises from the roots. Carbon dioxide enters through the stomata.',
  'Light energy splits water and releases oxygen.',
  'The plant stores the food it makes as glucose.',
].join('\n');

const FIXTURE_REEL: Reel = {
  title: 'Photosynthesis in one minute',
  cards: [
    { title: 'Plants make food', caption: 'A green leaf is a small factory. It builds its own food instead of eating.' },
    { title: 'Sunlight is trapped', caption: 'Chlorophyll, the green pigment inside the chloroplast, catches sunlight.' },
    { title: 'Two things go in', caption: 'Water comes up from the roots, and carbon dioxide comes in through the stomata.' },
    { title: 'Oxygen comes out', caption: 'Light energy splits water apart, and the oxygen the plant does not need leaves the leaf.' },
    { title: 'Food is stored', caption: 'The plant packs the food it made into glucose, which it can use later.' },
  ],
  quiz: [
    {
      question: 'Where does the carbon dioxide a leaf uses come from?',
      options: ['The roots', 'The stomata', 'The chloroplast', 'The glucose'],
      answerIndex: 1,
      explanation: 'Carbon dioxide enters the leaf through the stomata, the small openings on its surface.',
    },
  ],
};

// ---------- the Snapstudy app's shape ----------
//
// The real app (the one that has been running at snapstudy.*.workers.dev) posts
// { text, name } for a file's text or { topic } for a typed topic, with no mode
// field, and expects cards that each carry a spoken script and one small visual,
// plus quiz questions. Same Gemma call, different envelope.

type AppCard = { title: string; script: string; vis?: Record<string, unknown> };
type AppQuiz = { question: string; options: string[]; answer: number; explain: string };
type AppReel = { cards: AppCard[]; quiz: AppQuiz[]; style: string };

// A tiny drawing language on a 0-100 canvas. The model draws the card's idea
// with these primitives and nothing else.
const DRAW_OPS = ['line', 'poly', 'circle', 'rect', 'arc', 'arrow', 'text'];

function sanitizeDrawing(raw: unknown): Record<string, unknown>[] | null {
  const list = Array.isArray(raw) ? raw : null;
  if (!list || !list.length || list.length > 40) return null;
  const clamp = (value: unknown): number => {
    const n = Number(value);
    if (!Number.isFinite(n)) return NaN;
    return Math.min(100, Math.max(0, n));
  };
  const out: Record<string, unknown>[] = [];
  let labels = 0;
  for (const entry of list) {
    const prim = asRecord(entry);
    if (!prim) return null;
    const op = cleanString(prim.op, 10).toLowerCase();
    if (DRAW_OPS.indexOf(op) === -1) return null;
    if (op === 'text') {
      const t = cleanString(prim.t, 40);
      const x = clamp(prim.x), y = clamp(prim.y);
      if (!t || Number.isNaN(x) || Number.isNaN(y)) return null;
      labels++;
      if (labels > 12) return null;
      out.push({ op, x, y, t });
      continue;
    }
    if (op === 'poly') {
      const pts = (Array.isArray(prim.pts) ? prim.pts : []).slice(0, 12).map((pt) => {
        const pair = Array.isArray(pt) ? pt : [];
        return [clamp(pair[0]), clamp(pair[1])];
      });
      if (pts.length < 2 || pts.some((pt) => Number.isNaN(pt[0]) || Number.isNaN(pt[1]))) return null;
      out.push({ op, pts, closed: Boolean(prim.closed) });
      continue;
    }
    if (op === 'circle') {
      const x = clamp(prim.x), y = clamp(prim.y), r = clamp(prim.r);
      if ([x, y, r].some(Number.isNaN) || r < 1) return null;
      out.push({ op, x, y, r: Math.min(r, 50), fill: Boolean(prim.fill) });
      continue;
    }
    if (op === 'rect') {
      const x = clamp(prim.x), y = clamp(prim.y), w = clamp(prim.w), h = clamp(prim.h);
      if ([x, y, w, h].some(Number.isNaN)) return null;
      out.push({ op, x, y, w, h, fill: Boolean(prim.fill) });
      continue;
    }
    if (op === 'arc') {
      const x = clamp(prim.x), y = clamp(prim.y), r = clamp(prim.r), a0 = clamp(prim.a0), a1 = clamp(prim.a1);
      if ([x, y, r, a0, a1].some(Number.isNaN)) return null;
      out.push({ op, x, y, r: Math.min(r, 50), a0, a1 });
      continue;
    }
    const x1 = clamp(prim.x1), y1 = clamp(prim.y1), x2 = clamp(prim.x2), y2 = clamp(prim.y2);
    if ([x1, y1, x2, y2].some(Number.isNaN)) return null;
    out.push({ op, x1, y1, x2, y2 });
  }
  if (!labels) return null;
  return out;
}

// The five reel styles Gemma may pick from. Each one is a writing rule set,
// not a renderer: the style only chooses the words and, through them, which
// of the existing visual types fits.
const REEL_STYLES = ['whiteboard_sketch', 'documentary', 'analogy_first', 'misconception', 'exam_drill'];

// A closed vocabulary of drawn shapes. The model may only name one of these;
// anything else becomes no glyph, so it can never invent a shape we cannot draw.
const GLYPHS = ['sun', 'leaf', 'cell', 'circuit', 'drop', 'bulb', 'gear', 'book', 'person', 'arrow', 'flask', 'mountain'];

const VIS_TYPES = ['diagram', 'image', 'list', 'process', 'comparison', 'formula', 'code', 'keyword', 'timeline', 'equation'];

function cleanList(value: unknown, max: number, itemMax: number): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => cleanString(item, itemMax))
    .filter(Boolean)
    .slice(0, max);
}

// Only the visual shapes the app's renderer knows how to draw survive this.
function sanitizeVis(raw: unknown): Record<string, unknown> | null {
  const vis = asRecord(raw);
  if (!vis) return null;
  const type = cleanString(vis.type, 20).toLowerCase();
  if (VIS_TYPES.indexOf(type) === -1) return null;

  if (type === 'image') {
    // Only for a concrete, photographable subject the model can name in a few
    // words. The picture itself comes from Wikimedia Commons, no key.
    const q = cleanString(vis.q !== undefined ? vis.q : vis.query, 48);
    return q ? { type, q } : null;
  }
  if (type === 'diagram') {
    // A drawn card: a few labelled nodes and the arrows between them. Anything
    // malformed is dropped and the card falls back to its text.
    // A node is either a bare label or {t:"label", g:"glyph"}.
    const nodes: Array<{ t: string; g: string }> = [];
    for (const entry of Array.isArray(vis.nodes) ? vis.nodes : []) {
      if (typeof entry === 'string') {
        const t = cleanString(entry, 40);
        if (t) nodes.push({ t, g: '' });
        continue;
      }
      const node = asRecord(entry);
      if (!node) continue;
      const t = cleanString(node.t !== undefined ? node.t : node.label, 40);
      if (!t) continue;
      const g = cleanString(node.g !== undefined ? node.g : node.glyph, 16).toLowerCase();
      nodes.push({ t, g: GLYPHS.indexOf(g) >= 0 ? g : '' });
      if (nodes.length >= 6) break;
    }
    const askedLayout = cleanString(vis.layout, 12).toLowerCase();
    const layout = ['chain', 'compare', 'radial'].indexOf(askedLayout) >= 0 ? askedLayout : 'chain';
    if (nodes.length < (layout === 'compare' ? 2 : 3)) return null;
    const edges: [number, number][] = [];
    for (const entry of Array.isArray(vis.edges) ? vis.edges : []) {
      if (!Array.isArray(entry) || entry.length < 2) continue;
      const from = Number(entry[0]);
      const to = Number(entry[1]);
      if (!Number.isInteger(from) || !Number.isInteger(to)) continue;
      if (from < 0 || to < 0 || from >= nodes.length || to >= nodes.length || from === to) continue;
      edges.push([from, to]);
      if (edges.length >= 8) break;
    }
    return { type, nodes, layout, edges: edges.length ? edges : nodes.slice(1).map((_, i) => [i, i + 1] as [number, number]) };
  }
  if (type === 'list' || type === 'process') {
    const items = cleanList(vis.items, 5, 80);
    return items.length >= 2 ? { type, items } : null;
  }
  if (type === 'comparison') {
    const left = cleanList(vis.left, 4, 70);
    const right = cleanList(vis.right, 4, 70);
    if (!left.length || !right.length) return null;
    return { type, a: cleanString(vis.a, 24), b: cleanString(vis.b, 24), left, right };
  }
  if (type === 'formula') {
    const formula = cleanString(vis.formula, 120);
    return formula ? { type, formula, note: cleanString(vis.note, 90) } : null;
  }
  if (type === 'code') {
    const code = Array.isArray(vis.code)
      ? vis.code.map((line) => (typeof line === 'string' ? line.slice(0, 80) : '')).slice(0, 7)
      : [];
    return code.some((line) => line.trim()) ? { type, code } : null;
  }
  if (type === 'keyword') {
    const keyword = cleanString(vis.keyword, 60);
    return keyword ? { type, keyword } : null;
  }
  if (type === 'timeline') {
    const events = (Array.isArray(vis.events) ? vis.events : [])
      .map((entry) => asRecord(entry))
      .filter((entry): entry is Record<string, unknown> => !!entry)
      .map((entry) => ({ when: cleanString(entry.when, 24), what: cleanString(entry.what, 90) }))
      .filter((entry) => !!entry.what)
      .slice(0, 5);
    return events.length >= 2 ? { type, events } : null;
  }
  const steps = cleanList(vis.steps, 5, 90);
  return steps.length ? { type, steps, note: cleanString(vis.note, 90) } : null;
}

function legacyAnswerIndex(item: Record<string, unknown>, options: string[]): number {
  const raw = item.answer !== undefined ? item.answer : item.answerIndex;
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    const n = Math.trunc(raw);
    if (n >= 0 && n < options.length) return n;
    if (n === options.length) return n - 1; // a 1-based answer slipping through
    return -1;
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      if (n >= 0 && n < options.length) return n;
      if (n === options.length) return n - 1;
      return -1;
    }
    return options.findIndex((option) => option.toLowerCase() === trimmed.toLowerCase());
  }
  return -1;
}

function validateAppReel(raw: unknown): { ok: true; value: AppReel } | { ok: false; problems: string[] } {
  const record = asRecord(raw);
  if (!record) return { ok: false, problems: ['not an object'] };

  const problems: string[] = [];
  const cards: AppCard[] = [];
  for (const entry of Array.isArray(record.cards) ? record.cards : []) {
    const card = asRecord(entry);
    if (!card) continue;
    const title = cleanString(card.title, 70);
    const script = cleanString(card.script !== undefined ? card.script : card.caption, 320);
    if (!title || !script) continue;
    const built: AppCard = { title, script };
    const drawing = sanitizeDrawing((card as Record<string, unknown>).drawing);
    if (drawing) (built as unknown as Record<string, unknown>).drawing = drawing;
    const vis = sanitizeVis(card.vis);
    if (vis) built.vis = vis;
    cards.push(built);
    if (cards.length >= 8) break;
  }
  // Three cards, and the closing one always survives: keep the hook, one
  // middle beat, and the last card the model wrote.
  if (cards.length > 3) {
    const first = cards[0];
    const middle = cards[Math.floor(cards.length / 2)];
    const last = cards[cards.length - 1];
    cards.length = 0;
    cards.push(first, middle, last);
  }
  if (cards.length < 2) problems.push('needs at least 2 usable cards, got ' + cards.length);

  const quiz: AppQuiz[] = [];
  for (const entry of Array.isArray(record.quiz) ? record.quiz : []) {
    const item = asRecord(entry);
    if (!item) continue;
    const question = cleanString(item.question, 200);
    const options = (Array.isArray(item.options) ? item.options : [])
      .map((option) => cleanString(option, 100))
      .filter(Boolean)
      .slice(0, 4);
    const answer = legacyAnswerIndex(item, options);
    if (!question || options.length < 2 || answer < 0) continue;
    quiz.push({ question, options, answer, explain: cleanString(item.explain, 200) });
    if (quiz.length >= 5) break;
  }
  // a cards-only answer is still usable; the screen simply has no quiz


  if (problems.length) return { ok: false, problems };
  const asked = cleanString((record as Record<string, unknown>).style, 40).toLowerCase().replace(/[^a-z_]/g, '');
  const style = REEL_STYLES.indexOf(asked) >= 0 ? asked : 'whiteboard_sketch';
  return { ok: true, value: { cards, quiz, style } };
}

function appInstruction(kind: 'text' | 'topic', source: string): string {
  const head =
    kind === 'text'
      ? 'You turn study material into reels for a study app. The material below is the only source of facts.'
      : 'You turn a topic into teaching reels for a study app. Teach the basics of the topic accurately.';

  return [
    head,
    'Return raw JSON only. No code fences, no prose before or after, no markdown.',
    'Exactly this shape, one object, every key present:',
    '{"style":"whiteboard_sketch","cards":[{"title":"3-5 word heading","script":"two or three short spoken sentences that teach the point","vis":{"type":"diagram","nodes":["label","label","label"],"edges":[[0,1],[1,2]]},"drawing":[{"op":"circle","x":50,"y":55,"r":20},{"op":"text","x":50,"y":12,"t":"label"}]}],"quiz":[{"question":"one short question","options":["a","b","c","d"],"answer":0,"explain":"one short sentence"}]}',
    'How to write the cards:',
    '- Card 1 is the HOOK. Open with a question or a surprising claim about the topic. Never open with a definition.',
    '- One idea per card. Never two ideas in one card.',
    '- Every card carries something concrete: a metaphor, an analogy, or a real-world example a 14-year-old already knows.',
    '- Short sentences in plain student words. No textbook phrasing. Never reword the source sentence; say the same thing a different, simpler way.',
    '- The last card lands the point: what the student should remember.',
    '- Each script is two or three short sentences that explain the idea, not just name it. 300 characters at most.',
    '- Plain simple English. No markdown, no emoji, no numbering inside the text.',
    'How to choose the vis. Every card needs one, and it should be a diagram: a reel card should draw something, not print a caption.',
    '  {"type":"diagram","nodes":[{"t":"short label","g":"sun"},{"t":"short label","g":"leaf"},{"t":"short label"}],"edges":[[0,1],[1,2]]} for almost every idea: 3 to 6 labels of under 6 words each, and the arrows between them as index pairs',
    '  A diagram may also set "layout": "compare" for a wrong idea against the right one (two boxes, a cross and a tick), "radial" for one centre with up to four spokes, or leave it out for the default chain.',
    '  In a diagram node, "g" is the shape drawn next to the label, from this list only: sun, leaf, cell, circuit, drop, bulb, gear, book, person, arrow, flask, mountain. Pick the one that shows what the node IS. Leave g out when no shape fits. Never invent a shape name.',
    '  {"type":"process","items":["step 1","step 2","step 3"]} when the idea is a sequence',
    '  {"type":"comparison","a":"left label","b":"right label","left":["point"],"right":["point"]} when the idea is a contrast',
    '  {"type":"keyword","keyword":"one key term"} when one term is the idea',
    '  {"type":"formula","formula":"short formula","note":"what it means"} when the idea is a formula',
    '  {"type":"list","items":["point","point","point"]} only for genuinely parallel points, at most 3, each under 6 words',
    '  {"type":"image","q":"two or three words naming a real thing"} ONLY when the card is about something you can photograph: a leaf, a cell, a plant, a machine, a place. Never for an abstract idea, a process, a relationship or a comparison; those get a diagram.',
    'Every card also carries "drawing": an array of simple shapes on a 0-100 by 0-100 canvas that draws that card idea. Use only these ops:',
    '  {"op":"line","x1":10,"y1":50,"x2":90,"y2":50}  {"op":"arrow","x1":10,"y1":30,"x2":60,"y2":30}',
    '  {"op":"poly","pts":[[10,80],[50,20],[90,80]],"closed":false}  {"op":"circle","x":50,"y":50,"r":18,"fill":false}',
    '  {"op":"rect","x":20,"y":30,"w":30,"h":40,"fill":false}  {"op":"arc","x":50,"y":50,"r":30,"a0":0,"a1":180}',
    '  {"op":"text","x":50,"y":12,"t":"short label"}',
    '- At most 40 shapes and 12 labels. Labels are under five words. Every coordinate is between 0 and 100.',
    '- Draw the subject of the card, not decoration. A circuit: a closed loop with a battery and a bulb. A maths function: two axes with the curve. A molecule: labelled circles joined by bonds. A free-body diagram: a box with labelled force arrows. A process: shapes joined by arrows. A history idea: a line with marked points and labels.',
    '- Always include at least one text label so the drawing says what it shows.',
    '- A drawing needs 6 to 20 shapes. One circle and one word is not a drawing of the idea.',
    '- Circuit: four lines forming a closed loop, a battery as two short parallel lines across one side, a bulb as a circle on the loop, and a text label beside each.',
    '- Maths function: a horizontal axis and a vertical axis as arrows, then the curve as a poly of five or more points, with the formula as a text label.',
    '- Molecule: a circle per atom with a text label, and a line per bond.',
    '- Free-body diagram: a rect for the body, one arrow per force, a text label at each arrow head.',
    '- Process: three or more shapes joined by arrows, each shape labelled.',
    '- History or map idea: a line with three to five circles on it and a label under each point.',
    'The quiz:',
    '- exactly 1 question with exactly 4 options. "answer" is the 0-based index of the correct option.',
    '- It tests the single core idea of the reel, never a date, a name or trivia.',
    '- "explain" says why the tempting wrong answer is tempting, in one short sentence.',
    '- Facts must come from the ' + (kind === 'text' ? 'material below' : 'topic only') + '.',
    '',
    kind === 'text' ? 'Material:' : 'Topic:',
    '"""',
    source,
    '"""',
  ].join('\n');
}

const APP_REPAIR_INSTRUCTION =
  'The text below was meant to be a JSON object and it is not valid JSON. ' +
  'Return the same content as valid JSON only. No code fences, no explanation, no extra keys. ' +
  'Shape: {"cards":[{"title":"...","script":"...","vis":{"type":"list","items":["...","..."]}}],"quiz":[{"question":"...","options":["...","...","...","..."],"answer":0,"explain":"..."}]}';

const FIXTURE_APP: AppReel = {
  style: 'documentary',
  cards: [
    {
      title: 'Plants make their own food',
      script: 'A green leaf is a small factory. It builds its own food instead of eating.',
      vis: { type: 'process', items: ['Sunlight in', 'Water and carbon dioxide in', 'Glucose and oxygen out'] },
    },
    {
      title: 'Sunlight is trapped',
      script: 'Chlorophyll, the green pigment inside the chloroplast, catches sunlight.',
      vis: { type: 'keyword', keyword: 'Chlorophyll' },
    },
    {
      title: 'Two things go in',
      script: 'Water comes up from the roots, and carbon dioxide comes in through the stomata.',
      vis: { type: 'list', items: ['Water from the roots', 'Carbon dioxide through the stomata', 'Sunlight on the leaf'] },
    },
    {
      title: 'Oxygen comes out',
      script: 'Light energy splits water apart, and the oxygen the plant does not need leaves the leaf.',
      vis: { type: 'comparison', a: 'Goes in', b: 'Comes out', left: ['Water', 'Carbon dioxide'], right: ['Oxygen', 'Glucose'] },
    },
    {
      title: 'Food is stored',
      script: 'The plant packs the food it made into glucose, which it can use later.',
      vis: { type: 'keyword', keyword: 'Glucose' },
    },
  ],
  quiz: [
    {
      question: 'Where does the carbon dioxide a leaf uses come from?',
      options: ['The roots', 'The stomata', 'The chloroplast', 'The glucose'],
      answer: 1,
      explain: 'Carbon dioxide enters the leaf through the stomata, the small openings on its surface.',
    },
  ],
};

async function appReelResponse(options: {
  env: Env;
  apiKey: string;
  text: string;
  topic: string;
}): Promise<Response> {
  const source = (options.text || options.topic).slice(0, 12000);
  const minLength = options.text ? 12 : 2;
  if (source.trim().length < minLength) {
    return json({ error: 'bad_input', message: 'There is not enough here to make a reel.' }, 400);
  }

  if (!options.apiKey) {
    // No key set: clearly marked demo content so the flow can still be shown.
    return json({ mock: true, cards: FIXTURE_APP.cards, quiz: FIXTURE_APP.quiz });
  }

  try {
    const instruction = appInstruction(options.text ? 'text' : 'topic', source);
    // Three short cards and one quiz fit comfortably in 700 tokens; anything
    // more just makes Gemma talk longer and the student wait.
    const first = await askText({
      env: options.env,
      apiKey: options.apiKey,
      instruction,
      jsonMode: true,
      maxOutputTokens: 3000,
      // A slow answer that lands beats a fast failure. The screen waits 75s
      // and shows a live counter, so this path may use most of that.
      budgetMs: 70000,
      attemptMs: 45000,
    });
    const firstRaw = textFromResponse(first);
    const firstParsed = parseJsonLoose(firstRaw);
    let checked = firstParsed
      ? validateAppReel(firstParsed)
      : ({ ok: false, problems: ['not JSON'] } as { ok: false; problems: string[] });

    if (!checked.ok) {
      console.error('app reel unreadable:', checked.problems.join('; '), '| raw:', firstRaw.slice(0, 1200));
      const repair = await askText({
        env: options.env,
        apiKey: options.apiKey,
        jsonMode: true,
        instruction: APP_REPAIR_INSTRUCTION + '\n\nText to fix:\n' + firstRaw.slice(0, 6000),
        maxOutputTokens: 700,
        budgetMs: 20000,
        attemptMs: 20000,
      });
      const repaired = parseJsonLoose(textFromResponse(repair));
      checked = repaired
        ? validateAppReel(repaired)
        : ({ ok: false, problems: ['not JSON'] } as { ok: false; problems: string[] });
      if (!checked.ok) throw new GemmaError('unusable', 'repair failed: ' + checked.problems.join('; '));
    }

    return json(checked.value);
  } catch (error) {
    const kind = (error as { kind?: string }).kind || '';
    if (kind !== 'busy' && kind !== 'key_rejected') {
      console.error('app reel unreadable:', (error as Error).message);
    }
    return failureResponse(error);
  }
}

// ---------- the handler ----------

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;

  // Abuse control. A signed client token is not a user identity, but it names
  // one install, so the limits below can count it and a client cannot rotate a
  // bare id. A visitor without a token still gets one lesson's worth of calls.
  const headerToken = request.headers.get('x-ss-token') || '';
  const session = headerToken ? await verifySession(env, headerToken) : null;
  const who = session && session.id ? String(session.id) : '';
  const ip = clientIp(request);

  const shortWindow = await take(env, who ? 'tok-min' : 'ip-min', who || ip, who ? 10 : 6, 600);
  if (!shortWindow.ok) {
    return limited(shortWindow, who ? 'That is a lot of reels at once.' : 'That is a lot of reels at once. Give it a few minutes.');
  }
  const dayWindow = await take(env, who ? 'tok-day' : 'ip-day', who || ip, who ? 80 : 20, 86400);
  if (!dayWindow.ok) {
    return limited(dayWindow, 'This device has made its reels for today.');
  }

  let payload: {
    mode?: string;
    imageBase64?: string;
    mimeType?: string;
    text?: string;
    topic?: string;
    name?: string;
    u?: string;
  } | null = null;
  try {
    payload = (await request.json()) as {
      mode?: string;
      imageBase64?: string;
      mimeType?: string;
      text?: string;
      topic?: string;
      name?: string;
      u?: string;
    };
  } catch (error) {
    payload = null;
  }

  const apiKey = (env.GEMMA_API_KEY || '').trim();
  const mode = payload && payload.mode === 'reel' ? 'reel' : 'extract';

  // The Snapstudy app posts here with no mode: { text, name } for a file's text
  // or { topic } for a typed topic, and expects cards plus quiz back.
  const appText = String((payload && payload.text) || '').trim();
  const appTopic = String((payload && payload.topic) || '').trim();
  if (payload && !payload.mode && (appText || appTopic)) {
    return appReelResponse({ env, apiKey, text: appText, topic: appTopic });
  }

  if (mode === 'extract') {
    const base64 = String((payload && payload.imageBase64) || '').replace(/^data:[^,]*,/, '');
    const mimeType = String((payload && payload.mimeType) || 'image/jpeg');

    if (!base64) {
      return json({ error: 'bad_input', message: 'No image was sent.', next: 'Pick the image again.' }, 400);
    }

    // 8 MB of base64 is about 6 MB of image: far more than a phone photo needs,
    // and small enough that the model call has room to finish inside the limit.
    if (base64.length > 8_000_000) {
      return json({ error: 'too_large', message: 'That image is too large.', next: 'Try a smaller photo.' }, 413);
    }

    if (!apiKey) {
      // No key: clearly marked demo text, so the flow can still be shown.
      return json({ mock: true, text: FIXTURE_TEXT });
    }

    try {
      const body = await askAboutImage({
        env,
        apiKey,
        base64,
        mimeType,
        instruction: EXTRACT_INSTRUCTION,
      });
      const text = textFromResponse(body);
      if (!text) throw new GemmaError('unusable', 'empty text from the model');
      return json({ text });
    } catch (error) {
      return failureResponse(error);
    }
  }

  // mode === 'reel'
  const text = String((payload && payload.text) || '').trim();
  if (text.length < 20) {
    return json(
      {
        error: 'bad_input',
        message: 'There is not enough text to make a reel.',
        next: 'Add a line or two of the page, then tap Generate.',
      },
      400
    );
  }

  if (!apiKey) {
    return json({ mock: true, reel: FIXTURE_REEL });
  }

  try {
    const first = await askText({ env, apiKey, instruction: reelInstruction(text), jsonMode: true });
    const firstRaw = textFromResponse(first);
    let parsed = parseJsonLoose(firstRaw);
    let checked: ValidationResult = parsed
      ? validateReel(parsed)
      : { ok: false, problems: ['not JSON'] };

    if (!checked.ok) {
      // Exactly one repair attempt: show the model its own answer, ask for JSON only.
      const repair = await askText({
        env,
        apiKey,
        jsonMode: true,
        instruction: REPAIR_INSTRUCTION + '\n\nText to fix:\n' + firstRaw.slice(0, 6000),
      });
      const repairRaw = textFromResponse(repair);
      parsed = parseJsonLoose(repairRaw);
      checked = parsed ? validateReel(parsed) : { ok: false, problems: ['not JSON'] };
      if (!checked.ok) {
        throw new GemmaError('unusable', 'repair failed: ' + checked.problems.join('; '));
      }
    }

    return json({ reel: checked.value });
  } catch (error) {
    return failureResponse(error);
  }
}
