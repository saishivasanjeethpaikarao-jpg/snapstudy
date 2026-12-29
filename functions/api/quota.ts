// Cloudflare Pages Function: GET /api/quota
//
// The app shows "N AI replies left today". There is no shared counter here any
// more: the old Worker kept one, this build does not. The reply tells the app
// whether a Gemma key is configured and a flat daily allowance to display.

type Env = { GEMMA_API_KEY?: string };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export async function onRequestGet(context: { env: Env }): Promise<Response> {
  const key = !!(context.env.GEMMA_API_KEY || '').trim();
  return json({ key, remaining: key ? 40 : 0 });
}
