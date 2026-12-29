// Cloudflare Pages Function: POST /api/tts
//
// Voice for AI-made reels comes from Cloudflare Workers AI text-to-speech
// (Deepgram Aura-2, English). It runs on the same Cloudflare account the site
// is already on:
// no second account, no API key, no card. The model is English-only, so a
// Hinglish request is refused here and the app speaks it with the device
// voice instead. Any failure answers 503 and the app falls back the same way.
//
// The built-in course is unaffected: its voice is pre-recorded audio/*.mp3.

type AiBinding = { run: (model: string, input: Record<string, unknown>) => Promise<unknown> };

type Env = { AI?: AiBinding };

// Athena: clear, warm, moderate pace. Reads a lesson without sounding like a
// newsreader or a cartoon.
const SPEAKER = 'athena';

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function audioResponse(base64: string): Response {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const riff = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
  return new Response(bytes, {
    status: 200,
    headers: {
      'Content-Type': riff ? 'audio/wav' : 'audio/mpeg',
      'Content-Length': String(bytes.length),
      'Cache-Control': 'public, max-age=86400',
    },
  });
}

export async function onRequestPost(context: { request: Request; env: Env }): Promise<Response> {
  let payload: { text?: string; lang?: string } | null = null;
  try {
    payload = (await context.request.json()) as { text?: string; lang?: string };
  } catch (error) {
    payload = null;
  }

  const text = String((payload && payload.text) || '').replace(/\s+/g, ' ').trim().slice(0, 600);
  const lang = String((payload && payload.lang) || 'en');

  if (text.length < 2) return json({ error: 'bad_input', message: 'Nothing to say.' }, 400);
  if (lang !== 'en') return json({ error: 'tts_off', message: 'Hinglish is spoken by the device voice.' }, 503);
  if (!context.env.AI) return json({ error: 'tts_off', message: 'No voice binding on this deployment.' }, 503);

  try {
    // Aura-2 answers with audio bytes; older TTS models answered base64 JSON.
    // Both shapes are handled so a model swap cannot break the voice.
    const out = (await context.env.AI.run('@cf/deepgram/aura-2-en', {
      text,
      speaker: SPEAKER,
      encoding: 'mp3',
    })) as unknown;

    if (out instanceof ReadableStream || out instanceof ArrayBuffer || ArrayBuffer.isView(out)) {
      return new Response(out as BodyInit, {
        status: 200,
        headers: { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'public, max-age=86400' },
      });
    }
    const maybe = out as { audio?: string };
    if (maybe && typeof maybe.audio === 'string' && maybe.audio) return audioResponse(maybe.audio);
    return json({ error: 'tts_failed', message: 'The voice model returned no audio.' }, 502);
  } catch (error) {
    const message = String((error as Error).message || error).slice(0, 140);
    console.error('[tts] ' + message);
    return json({ error: 'tts_failed', message }, 502);
  }
}
