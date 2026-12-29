// Cloudflare Pages Function: GET /api/stock?q=...
//
// One keyless picture search: Openverse (Creative Commons). It is not a model,
// so the Gemma-only rule is untouched. When Openverse has nothing, or is
// throttled, this answers {} and the app falls back to Wikimedia Commons and
// then to its own drawn visual. Nothing here may ever break a reel.

const UA = 'snapstudy/1.0 (study app; picture lookup)';
const TTL_MS = 6 * 60 * 60 * 1000;
const CACHE = new Map<string, { at: number; body: unknown }>();

function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=21600' },
  });
}

type OpenverseImage = {
  title?: string;
  url?: string;
  thumbnail?: string;
  creator?: string;
  license?: string;
  license_version?: string;
  source?: string;
};

async function openverse(query: string): Promise<unknown> {
  const url =
    'https://api.openverse.org/v1/images/?page_size=6&mature=false&q=' + encodeURIComponent(query);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 6000);
  try {
    const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json' }, signal: controller.signal });
    if (!res.ok) return {};
    const data = (await res.json()) as { results?: OpenverseImage[] };
    for (const item of data.results || []) {
      const src = item.thumbnail || item.url;
      if (!src || !/^https:\/\//.test(src)) continue;
      const lic = [item.license, item.license_version].filter(Boolean).join(' ').toUpperCase();
      return {
        src,
        lic,
        art: (item.creator || '').slice(0, 60),
        from: 'Openverse',
      };
    }
    return {};
  } catch (error) {
    return {};
  } finally {
    clearTimeout(timer);
  }
}

export async function onRequestGet(context: { request: Request }): Promise<Response> {
  const query = (new URL(context.request.url).searchParams.get('q') || '').trim().slice(0, 80);
  if (query.length < 3) return json({});
  const hit = CACHE.get(query);
  if (hit && Date.now() - hit.at < TTL_MS) return json(hit.body);
  const body = await openverse(query);
  // Keep the cache small: a long-lived isolate would otherwise grow it forever.
  if (CACHE.size > 200) {
    const oldest = [...CACHE.entries()].sort((a, b) => a[1].at - b[1].at).slice(0, 50);
    for (const [key] of oldest) CACHE.delete(key);
  }
  CACHE.set(query, { at: Date.now(), body });
  return json(body);
}
