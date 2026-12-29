// Cloudflare Pages Function: POST /api/chat
//
// The app's study chat. The browser sends the last few turns plus the saved
// profile; Gemma answers. The key is read from env.GEMMA_API_KEY (Cloudflare
// dashboard, or .dev.vars for local runs) and never reaches the browser.

type Env = {
  GEMMA_API_KEY?: string;
  GEMMA_MODEL_PRIMARY?: string;
  GEMMA_MODEL_FALLBACK?: string;
};

const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta';
const DEFAULT_PRIMARY = 'gemma-4-26b-a4b-it';
const DEFAULT_FALLBACK = 'gemma-4-31b-it';

type ChatTurn = { role?: string; text?: string };

type ResponsePart = { text?: string; thought?: boolean };
type GenerateResponse = {
  candidates?: Array<{ content?: { parts?: ResponsePart[] } }>;
  promptFeedback?: { blockReason?: string };
  error?: { message?: string; status?: string };
};

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function models(env: Env): string[] {
  const primary = (env.GEMMA_MODEL_PRIMARY || DEFAULT_PRIMARY).trim();
  const fallback = (env.GEMMA_MODEL_FALLBACK || DEFAULT_FALLBACK).trim();
  return primary === fallback ? [primary] : [primary, fallback];
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function clean(value: unknown, max: number): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function instruction(messages: ChatTurn[], profile: Record<string, unknown>): string {
  const lines: string[] = [
    'You are Snapstudy, a friendly study assistant inside a study-reels app.',
    'Answer in plain, simple English, short and concrete. Prefer 2-6 sentences, or a short list.',
    'Never use markdown tables. No emoji.',
  ];

  const name = clean(profile.name, 60);
  const stage = clean(profile.stage, 30);
  const classYear = clean(profile.classYear, 30);
  const field = clean(profile.field, 60);
  const goal = clean(profile.goal, 60);
  const level = clean(profile.level, 30);
  if (name) lines.push('The student is called ' + name + '.');
  if (stage || classYear) lines.push('They are in ' + [stage, classYear].filter(Boolean).join(', ') + '.');
  if (field) lines.push('They study ' + field + '.');
  if (goal) lines.push('Their goal is ' + goal + '.');
  if (level) lines.push('Their English is ' + level + '; match that level.');

  lines.push('', 'Conversation so far:');
  for (const turn of messages) {
    const text = clean(turn.text, 1200);
    if (!text) continue;
    lines.push((turn.role === 'model' ? 'Snapstudy: ' : 'Student: ') + text);
  }
  lines.push('', 'Write only your next reply to the student. No preamble, no labels.');
  return lines.join('\n');
}

function textFromResponse(body: GenerateResponse | null): string {
  const candidate = body && body.candidates && body.candidates[0];
  if (!candidate || !candidate.content) return '';
  return (candidate.content.parts || [])
    .filter((part) => typeof part.text === 'string' && part.thought !== true)
    .map((part) => part.text as string)
    .join('')
    .trim();
}

const CHAT_BUDGET_MS = 45000;
const CHAT_ATTEMPT_MS = 30000;

async function callModel(options: { apiKey: string; model: string; prompt: string }): Promise<{ status: number; body: GenerateResponse | null }> {
  const url = API_ROOT + '/models/' + encodeURIComponent(options.model) + ':generateContent';
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), CHAT_ATTEMPT_MS);
  const res = await fetch(url, {
    signal: ctl.signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': options.apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: options.prompt }] }],
      generationConfig: { maxOutputTokens: 700, thinkingConfig: { thinkingLevel: 'minimal' } },
    }),
  });
  let body: GenerateResponse | null = null;
  try {
    body = (await res.json()) as GenerateResponse;
  } catch (error) {
    body = null;
  } finally {
    clearTimeout(timer);
  }
  return { status: res.status, body };
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  const { request, env } = context;

  let payload: { messages?: ChatTurn[]; profile?: Record<string, unknown> } | null = null;
  try {
    payload = (await request.json()) as { messages?: ChatTurn[]; profile?: Record<string, unknown> };
  } catch (error) {
    payload = null;
  }

  const messages = (payload && Array.isArray(payload.messages) ? payload.messages : []).slice(-20);
  const profile = (payload && payload.profile) || {};
  const lastUser = [...messages].reverse().find((turn) => turn && turn.role === 'user' && clean(turn.text, 1200));
  if (!lastUser) {
    return json({ error: 'bad_input', message: 'Ask a question first.' }, 400);
  }

  const apiKey = (env.GEMMA_API_KEY || '').trim();
  if (!apiKey) {
    return json({
      mock: true,
      reply: 'Gemma is not switched on yet for this build (no API key is set), so I cannot answer for real. Everything else in the app works.',
    });
  }

  const prompt = instruction(messages, profile);
  let lastStatus = 502;
  let lastMessage = '';
  const started = Date.now();

  // Same shape as the reel path: walk every Gemma model, round after round,
  // with backoff, until the budget runs out.
  for (let round = 0; round < 4 && Date.now() - started < CHAT_BUDGET_MS; round++) {
  for (const model of models(env)) {
    if (Date.now() - started > CHAT_BUDGET_MS) break;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const result = await callModel({ apiKey, model, prompt });
        if (result.status === 200) {
          const blocked = result.body && result.body.promptFeedback && result.body.promptFeedback.blockReason;
          const reply = textFromResponse(result.body);
          if (blocked) return json({ error: 'blocked', message: 'That question was blocked.' }, 422);
          if (reply) return json({ reply });
          lastStatus = 502;
          lastMessage = 'empty reply';
          break;
        }
        lastStatus = result.status;
        lastMessage = (result.body && result.body.error && result.body.error.message) || 'HTTP ' + result.status;
        if (/API key not valid|API_KEY_INVALID|API key expired/i.test(lastMessage)) {
          return json({ error: 'key_rejected', message: 'The API key was rejected.' }, 401);
        }
        if (result.status === 429 || result.status >= 500) {
          await sleep(400 * Math.pow(2, attempt) + Math.floor(Math.random() * 250));
          continue;
        }
        break;
      } catch (error) {
        lastStatus = 503;
        lastMessage = (error as Error).name === 'AbortError' ? 'attempt timed out' : (error as Error).message || 'network';
        await sleep(300);
      }
    }
    if (lastStatus === 401) break;
  }
    if (lastStatus === 401) break;
    if (lastStatus === 429 || lastStatus >= 500) await sleep(Math.min(600 * Math.pow(2, round), 4000) + Math.floor(Math.random() * 400));
  }

  const busy = lastStatus === 429 || lastStatus >= 500 || lastStatus === 503;
  return json(
    {
      error: busy ? 'busy' : 'unusable',
      message: busy ? 'Gemma is busy right now.' : 'The model answered with something we could not read.',
    },
    busy ? 503 : 502
  );
}
