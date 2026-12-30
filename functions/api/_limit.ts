// Shared rate limiting for the AI endpoints.
//
// Counts live in D1 when a database binding is present, so the limit holds
// across every isolate and every colo. If no binding is configured the limiter
// falls back to a per-isolate counter, which is weaker but still stops a single
// client from hammering one instance; the response says which mode ran.

export type LimitEnv = { SNAPSTUDY_DB?: D1Like; DB?: D1Like; [key: string]: unknown };

type D1Result = { results?: Record<string, unknown>[] };
type D1Stmt = {
  bind: (...values: unknown[]) => D1Stmt;
  run: () => Promise<unknown>;
  first: <T = Record<string, unknown>>() => Promise<T | null>;
};
type D1Like = { prepare: (sql: string) => D1Stmt };

const MEM = new Map<string, { bucket: number; count: number }>();

export type LimitVerdict = {
  ok: boolean;
  remaining: number;
  retryAfter: number;
  mode: 'd1' | 'memory';
};

function db(env: LimitEnv): D1Like | null {
  const candidate = (env.SNAPSTUDY_DB || env.DB) as D1Like | undefined;
  return candidate && typeof candidate.prepare === 'function' ? candidate : null;
}

export async function take(
  env: LimitEnv,
  scope: string,
  key: string,
  limit: number,
  windowSeconds: number
): Promise<LimitVerdict> {
  const now = Math.floor(Date.now() / 1000);
  const bucket = Math.floor(now / windowSeconds) * windowSeconds;
  const retryAfter = bucket + windowSeconds - now;
  const store = db(env);

  if (!store) {
    const id = scope + ':' + key + ':' + bucket;
    if (MEM.size > 5000) MEM.clear();
    const entry = MEM.get(id) || { bucket, count: 0 };
    entry.count += 1;
    MEM.set(id, entry);
    return { ok: entry.count <= limit, remaining: Math.max(0, limit - entry.count), retryAfter, mode: 'memory' };
  }

  await store
    .prepare(
      'INSERT INTO rate_limits (scope, key, bucket, count) VALUES (?, ?, ?, 1) ' +
        'ON CONFLICT(scope, key, bucket) DO UPDATE SET count = count + 1'
    )
    .bind(scope, key, bucket)
    .run();
  const row = await store
    .prepare('SELECT count FROM rate_limits WHERE scope = ? AND key = ? AND bucket = ?')
    .bind(scope, key, bucket)
    .first<{ count: number }>();
  const count = Number(row && row.count) || 1;
  return { ok: count <= limit, remaining: Math.max(0, limit - count), retryAfter, mode: 'd1' };
}

export function clientIp(request: Request): string {
  const h = request.headers;
  return (
    h.get('cf-connecting-ip') ||
    (h.get('x-forwarded-for') || '').split(',')[0].trim() ||
    'unknown'
  );
}

export function limited(verdict: LimitVerdict, message: string): Response {
  return new Response(
    JSON.stringify({
      error: 'rate_limited',
      message,
      next: 'Give it a minute and try again.',
      retryAfter: verdict.retryAfter,
    }),
    {
      status: 429,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Retry-After': String(verdict.retryAfter),
      },
    }
  );
}
