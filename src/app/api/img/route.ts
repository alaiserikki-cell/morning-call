// Same-origin image proxy so ad creatives can be exported as PNG (canvas needs CORS-clean images).
const MAX_BYTES = 5 * 1024 * 1024;
const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|\[?::1|0\.)/i;

export async function GET(req: Request) {
  const u = new URL(req.url).searchParams.get("u");
  let target: URL;
  try {
    target = new URL(u ?? "");
  } catch {
    return new Response("bad url", { status: 400 });
  }
  if (target.protocol !== "https:" || PRIVATE_HOST.test(target.hostname)) return new Response("not allowed", { status: 400 });
  const res = await fetch(target, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "Mozilla/5.0 (compatible; MorningCallBot/0.1)" } }).catch(() => null);
  const type = res?.headers.get("content-type") ?? "";
  if (!res?.ok || !type.startsWith("image/")) return new Response("not an image", { status: 404 });
  const buf = await res.arrayBuffer();
  if (buf.byteLength > MAX_BYTES) return new Response("too large", { status: 413 });
  return new Response(buf, { headers: { "content-type": type, "cache-control": "public, max-age=86400, s-maxage=604800" } });
}
