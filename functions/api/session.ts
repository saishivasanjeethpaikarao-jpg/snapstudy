// POST /api/session -> { token, ttl }
//
// Issues a short-lived signed client token. It is not a user identity: it names
// one install of the app so the AI endpoints can count its use and so a client
// cannot simply rotate the id it sends. Signed with HMAC-SHA256 over a secret
// the deployment already holds.

type Env = { SS_TOKEN_SECRET?: string; GEMMA_API_KEY?: string };

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}

function b64url(bytes: ArrayBuffer | Uint8Array): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let out = '';
  for (const b of view) out += String.fromCharCode(b);
  return btoa(out).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function key(env: Env): Promise<CryptoKey | null> {
  const secret = (env.SS_TOKEN_SECRET || env.GEMMA_API_KEY || '').trim();
  if (!secret) return null;
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

export async function sign(env: Env, payload: Record<string, unknown>): Promise<string | null> {
  const k = await key(env);
  if (!k) return null;
  const body = b64url(new TextEncoder().encode(JSON.stringify(payload)));
  const mac = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(body));
  return body + '.' + b64url(mac);
}

export async function verify(env: Env, token: string): Promise<Record<string, unknown> | null> {
  const parts = String(token || '').split('.');
  if (parts.length !== 2) return null;
  const k = await key(env);
  if (!k) return null;
  const mac = parts[1].replace(/-/g, '+').replace(/_/g, '/');
  const raw = Uint8Array.from(atob(mac), (c) => c.charCodeAt(0));
  const good = await crypto.subtle.verify('HMAC', k, raw, new TextEncoder().encode(parts[0]));
  if (!good) return null;
  try {
    const decoded = atob(parts[0].replace(/-/g, '+').replace(/_/g, '/'));
    const payload = JSON.parse(decoded) as Record<string, unknown>;
    const exp = Number(payload.exp) || 0;
    if (exp && exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch (error) {
    return null;
  }
}

export async function onRequestPost(context: { env: Env }): Promise<Response> {
  const ttl = 60 * 60 * 24 * 30;
  const payload = {
    id: crypto.randomUUID(),
    iat: Math.floor(Date.now() / 1000),
    exp: Math.floor(Date.now() / 1000) + ttl,
  };
  const token = await sign(context.env, payload);
  if (!token) return json({ error: 'session_off', message: 'No signing secret is configured.' }, 503);
  return json({ token, ttl });
}
