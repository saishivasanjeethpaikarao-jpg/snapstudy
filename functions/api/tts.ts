// Cloudflare Pages Function: POST /api/tts
//
// Voice for AI-made reels comes from Cloudflare Workers AI text-to-speech
// (MeloTTS). It runs on the same Cloudflare account the site is already on:
// no second account, no API key, no card. The model is English-only, so a
// Hinglish request is refused here and the app speaks it with the device
// voice instead. Any failure answers 503 and the app falls back the same way.
//
// The built-in course is unaffected: its voice is pre-recorded audio/*.mp3.

type AiBinding = { run: (model: string, input: Record<string, unknown>) => Promise<unknown> };

type Env = { AI?: AiBinding };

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
    const out = (await context.env.AI.run('@cf/myshell-ai/melotts', { prompt: text, lang: 'en' })) as { audio?: string };
    if (!out || !out.audio) return json({ error: 'tts_failed', message: 'The voice model returned no audio.' }, 502);
    return audioResponse(out.audio);
  } catch (error) {
    const message = String((error as Error).message || error).slice(0, 140);
    console.error('[tts] ' + message);
    return json({ error: 'tts_failed', message }, 502);
  }
}
