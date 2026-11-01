// Light website crawl: homepage + up to 10 same-site pages, Shopify products.json if present.
// Hard cap of 15 requests (robots.txt included), and robots.txt Disallow rules for * are respected.

const UA = "Mozilla/5.0 (compatible; MorningCallBot/0.1; +brand analysis on user request)";
const MAX_REQUESTS = 15;
const MAX_PAGES = 10;

export type Product = { name: string; type: string; tags: string[]; price: number | null };

export type BrandInfo = {
  url: string;
  name: string | null;
  description: string | null;
  heroClaims: string[];
  categories: { name: string; count: number }[];
  priceRange: { min: number; max: number; currency: string } | null;
  products: Product[];
  toneWords: string[];
  youtubeLinks: string[];
  pagesFetched: number;
  isShopify: boolean;
  blocked: boolean; // homepage refused us (bot protection or robots.txt)
};

export function normalizeUrl(input: string): string | null {
  let s = input.trim();
  if (!s) return null;
  if (!/^https?:\/\//i.test(s)) {
    if (!/^[\w-]+(\.[\w-]+)+(\/.*)?$/.test(s)) return null;
    s = `https://${s}`;
  }
  try {
    const u = new URL(s);
    if (!u.hostname.includes(".")) return null;
    return u.toString();
  } catch {
    return null;
  }
}

function robotsAllows(rules: string[], path: string) {
  return !rules.some((r) => r && path.startsWith(r));
}

function parseRobots(txt: string): string[] {
  const disallow: string[] = [];
  let applies = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const [k, ...rest] = line.split(":");
    const v = rest.join(":").trim();
    if (/^user-agent$/i.test(k)) applies = v === "*" || /morningcall/i.test(v);
    else if (applies && /^disallow$/i.test(k) && v) disallow.push(v.replace(/\*.*$/, ""));
  }
  return disallow;
}

const decode = (s: string) =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&rsquo;|&#8217;/g, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&[a-z]+;/g, " ");

const stripTags = (s: string) => decode(s.replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

function meta(html: string, name: string) {
  const re = new RegExp(`<meta[^>]+(?:name|property)=["']${name}["'][^>]*content=["']([^"']+)["']`, "i");
  const re2 = new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]*(?:name|property)=["']${name}["']`, "i");
  return decode(html.match(re)?.[1] ?? html.match(re2)?.[1] ?? "").trim() || null;
}

function headings(html: string) {
  const out: string[] = [];
  for (const m of html.matchAll(/<h[12][^>]*>([\s\S]*?)<\/h[12]>/gi)) {
    const t = stripTags(m[1]);
    if (t.length >= 4 && t.length <= 140) out.push(t);
  }
  return out;
}

const YT_RE = /https?:\/\/(?:www\.)?(?:youtube\.com\/(?:@[\w.\-%]+|channel\/UC[\w-]{22}|c\/[\w.\-%]+|user\/[\w.\-]+)|youtu\.be\/[\w-]{11})/gi;

const STOP = new Set(
  "the and for with your you our are from this that have has was not but all can will more into get its it's out new shop now one only best just what when how why who about their them they his her any each also very most make made than then off up use using per over buy sale cart free home view collection collections products product account login sign search menu close add items item price rs inr".split(
    " "
  )
);

function toneWords(texts: string[]) {
  const counts = new Map<string, number>();
  for (const t of texts)
    for (const w of t.toLowerCase().match(/[a-z][a-z'-]{3,}/g) ?? [])
      if (!STOP.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
  return [...counts.entries()]
    .filter(([, c]) => c >= 2)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 12)
    .map(([w]) => w);
}

export async function crawlWebsite(startUrl: string, opts: { homepageOnly?: boolean } = {}): Promise<BrandInfo> {
  const base = new URL(startUrl);
  let requests = 0;
  const maxRequests = opts.homepageOnly ? 2 : MAX_REQUESTS;
  const get = async (url: string, ms = 7000) => {
    if (requests >= maxRequests) return null;
    requests++;
    try {
      const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/html,application/json" }, signal: AbortSignal.timeout(ms), redirect: "follow" });
      if (!res.ok) return null;
      return await res.text();
    } catch {
      return null;
    }
  };

  const robotsTxt = await get(`${base.origin}/robots.txt`, 4000);
  const disallow = robotsTxt ? parseRobots(robotsTxt) : [];

  const info: BrandInfo = {
    url: base.origin,
    name: null,
    description: null,
    heroClaims: [],
    categories: [],
    priceRange: null,
    products: [],
    toneWords: [],
    youtubeLinks: [],
    pagesFetched: 0,
    isShopify: false,
    blocked: false,
  };

  const home = robotsAllows(disallow, base.pathname) ? await get(base.toString()) : null;
  info.blocked = !home;
  const yt = new Set<string>();
  const texts: string[] = [];
  if (home) {
    info.pagesFetched++;
    info.name = meta(home, "og:site_name") ?? stripTags(home.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").split(/[|\-–]/)[0].trim() ?? null;
    info.description = meta(home, "description") ?? meta(home, "og:description");
    info.heroClaims = headings(home).slice(0, 8);
    texts.push(...info.heroClaims, info.description ?? "");
    for (const m of home.matchAll(YT_RE)) yt.add(m[0]);
    info.isShopify = /cdn\.shopify\.com|Shopify\.theme/i.test(home);
  }

  // Shopify catalog, if exposed.
  if (robotsAllows(disallow, "/products.json")) {
    const pj = await get(`${base.origin}/products.json?limit=250`);
    if (pj) {
      try {
        const data = JSON.parse(pj);
        if (Array.isArray(data.products)) {
          info.isShopify = true;
          info.products = data.products.slice(0, 250).map((p: any) => {
            const prices = (p.variants ?? []).map((v: any) => Number(v.price)).filter((n: number) => n > 0);
            return {
              name: String(p.title ?? ""),
              type: String(p.product_type ?? ""),
              tags: Array.isArray(p.tags) ? p.tags.slice(0, 8) : String(p.tags ?? "").split(",").map((t: string) => t.trim()).filter(Boolean).slice(0, 8),
              price: prices.length ? Math.min(...prices) : null,
            };
          });
        }
      } catch {
        /* not JSON, not Shopify */
      }
    }
  }

  // Up to 10 same-site pages, favouring catalog/about pages.
  if (home) {
    const links = new Set<string>();
    for (const m of home.matchAll(/href=["']([^"'#]+)["']/gi)) {
      try {
        const u = new URL(m[1], base);
        if (u.hostname === base.hostname && u.pathname !== "/" && !/\.(jpg|png|svg|css|js|pdf|webp)$/i.test(u.pathname)) links.add(u.origin + u.pathname);
      } catch {}
    }
    const score = (u: string) => (/\/(collections|products|shop|category)/.test(u) ? 0 : /about|story/.test(u) ? 1 : 2);
    const picked = [...links].filter((u) => robotsAllows(disallow, new URL(u).pathname)).sort((a, b) => score(a) - score(b)).slice(0, MAX_PAGES);
    const pages = await Promise.all(picked.map((u) => get(u, 6000)));
    for (const p of pages) {
      if (!p) continue;
      info.pagesFetched++;
      texts.push(...headings(p).slice(0, 6));
      for (const m of p.matchAll(YT_RE)) yt.add(m[0]);
      if (!info.products.length) {
        // Non-Shopify fallback: product names from JSON-LD.
        for (const m of p.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
          try {
            const j = JSON.parse(m[1]);
            for (const it of Array.isArray(j) ? j : [j]) {
              if (it?.["@type"] === "Product" && it.name) {
                const price = Number(it.offers?.price ?? it.offers?.[0]?.price);
                info.products.push({ name: String(it.name), type: String(it.category ?? ""), tags: [], price: price > 0 ? price : null });
              }
            }
          } catch {}
        }
      }
    }
  }

  const cat = new Map<string, number>();
  for (const p of info.products) if (p.type) cat.set(p.type, (cat.get(p.type) ?? 0) + 1);
  info.categories = [...cat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, count]) => ({ name, count }));
  const prices = info.products.map((p) => p.price).filter((n): n is number => n != null);
  // products.json carries no currency; only label INR when the homepage shows rupee prices.
  const currency = home && /₹|\bINR\b|\bRs\.?\s?\d/.test(home) ? "INR" : "";
  if (prices.length) info.priceRange = { min: Math.min(...prices), max: Math.max(...prices), currency };
  info.toneWords = toneWords(texts.concat(info.products.map((p) => p.name)));
  info.youtubeLinks = [...yt];
  return info;
}

/** Pulls the first non-social website link out of a channel description. */
export function websiteFromText(text: string): string | null {
  for (const m of text.matchAll(/https?:\/\/[^\s)"'<>]+/gi)) {
    const u = m[0];
    if (!/youtube|youtu\.be|instagram|facebook|twitter|x\.com|linkedin|wa\.me|whatsapp|bit\.ly|linktr\.ee|t\.me|amzn|amazon|flipkart|play\.google|apps\.apple/i.test(u)) {
      const n = normalizeUrl(u);
      if (n) return new URL(n).origin;
    }
  }
  return null;
}
