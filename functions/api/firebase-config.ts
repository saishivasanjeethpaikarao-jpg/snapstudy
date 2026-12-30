// GET /api/firebase-config -> { apiKey }
//
// The Firebase web key is not a secret in the way a server key is, but it does
// not belong in a public repository either: keeping it in the deployment means
// it can be rotated without a commit, and secret scanning stays quiet. The rest
// of the Firebase config (project id, auth domain, app id) is not sensitive and
// stays in sync.js.

type Env = { FIREBASE_API_KEY?: string };

export async function onRequestGet(context: { env: Env }): Promise<Response> {
  const apiKey = (context.env.FIREBASE_API_KEY || '').trim();
  return new Response(JSON.stringify({ apiKey }), {
    status: apiKey ? 200 : 503,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
