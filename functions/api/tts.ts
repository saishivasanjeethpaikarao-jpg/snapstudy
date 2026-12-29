// Cloudflare Pages Function: POST /api/tts
//
// Voice for AI-made reels used to come from a text-to-speech service behind the
// old Worker. This build has no second AI provider: every model call here goes
// to Gemma, and Gemma does not speak. The app already handles a missing voice -
// it labels the reel "Voice not available" and keeps the text - so this answers
// clearly instead of failing silently.
//
// The built-in course is unaffected: its voice is pre-recorded audio/*.mp3.

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export async function onRequestPost(): Promise<Response> {
  return json({ error: 'tts_off', message: 'Voice for AI reels is not available in this build.' }, 503);
}
