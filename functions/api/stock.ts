// Cloudflare Pages Function: GET /api/stock?q=...
//
// The old Worker proxied a stock-photo search. This build does not: the app
// already falls back to Wikimedia Commons for a picture, which needs no key.
// An empty answer here sends it straight down that path.

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

export async function onRequestGet(): Promise<Response> {
  return json({});
}
