// Website read for the brand kit: products, logo, colors, and a little copy for tone.
// Order: Shopify /products.json → sitemap product URLs → JSON-LD on product pages.
// Hard cap of 15 requests (robots.txt included). robots.txt Disallow rules for * are respected,
// and the first 429 from a site stops all further requests to it (we never work around bot protection).

const UA = "Mozilla/5.0 (compatible; MorningCallBot/0.1; +brand analysis on user request)";
const MAX_REQUESTS = 15;
export const MAX_PRODUCTS = 12;

export type Product = {
  name: string;
  type: string;
  tags: string[];
  price: number | null;
  currency: string; // "" when the site doesn't say
  imageUrl: string | null;
  url: string | null;
};

export type BrandInfo = {
  url: string;
  name: string | null;
  description: string | null;
  heroClaims: string[];
  categories: { name: string; count: number }[];
  priceRange: { min: number; max: number; currency: string } | null;
  products: Product[];
  productSource: "products.json" | "sitemap" | "json-ld" | null;
  logoUrl: string | null;
  colors: string[];
  toneWords: string[];
  youtubeLinks: string[];
  pagesFetched: number;
  requests: number;
  isShopify: boolean;
  blocked: boolean; // homepage refused us (bot protection or robots.txt)
  rateLimited: boolean; // the site answered 429, so we stopped asking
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

type RobotsRule = { allow: boolean; pattern: string; re: RegExp };

/** Longest matching rule wins; Allow wins a tie (RFC 9309). `*` and a trailing `$` are supported. */
export function robotsAllows(rules: RobotsRule[], path: string) {
  let best: RobotsRule | null = null;
  for (const r of rules)
    if (r.re.test(path) && (!best || r.pattern.length > best.pattern.length || (r.pattern.length === best.pattern.length && r.allow))) best = r;
  return !best || best.allow;
}

export function parseRobots(txt: string): RobotsRule[] {
  const rules: RobotsRule[] = [];
  let applies = false;
  let inAgents = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const [k, ...rest] = line.split(":");
    const v = rest.join(":").trim();
    if (/^user-agent$/i.test(k)) {
      // Consecutive User-agent lines form one group.
      const match = v === "*" || /morningcall/i.test(v);
      applies = inAgents ? applies || match : match;
      inAgents = true;
      continue;
    }
    inAgents = false;
    if (!applies || !v || !/^(dis)?allow$/i.test(k)) continue;
    const body = v.replace(/[.+?^{}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
    rules.push({ allow: /^allow$/i.test(k), pattern: v, re: new RegExp(`^${body.endsWith("\\$") ? body.slice(0, -2) + "$" : body}`) });
  }
  return rules;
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

const abs = (href: string | null | undefined, base: URL) => {
  if (!href) return null;
  try {
    return new URL(decode(href).replace(/^http:\/\//i, "https://"), base).toString();
  } catch {
    return null;
  }
};

/** Logo: apple-touch-icon, then a header <img> that looks like a logo, then og:image. */
function findLogo(html: string, base: URL) {
  const touch = html.match(/<link[^>]+rel=["'][^"']*apple-touch-icon[^"']*["'][^>]*href=["']([^"']+)["']/i)?.[1] ?? html.match(/<link[^>]+href=["']([^"']+)["'][^>]*rel=["'][^"']*apple-touch-icon/i)?.[1];
  if (touch) return abs(touch, base);
  const header = html.match(/<header[\s\S]*?<\/header>/i)?.[0] ?? html.slice(0, 20000);
  for (const m of header.matchAll(/<img[^>]+>/gi)) {
    if (/logo/i.test(m[0])) {
      const src = m[0].match(/\s(?:src|data-src)=["']([^"']+)["']/i)?.[1];
      if (src) return abs(src, base);
    }
  }
  return abs(meta(html, "og:image"), base);
}

const HEX = /#(?:[0-9a-f]{6}|[0-9a-f]{3})\b/i;
const toHex6 = (h: string) => (h.length === 4 ? `#${h[1]}${h[1]}${h[2]}${h[2]}${h[3]}${h[3]}` : h).toLowerCase();
const isNeutral = (hex: string) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255];
  return Math.max(r, g, b) - Math.min(r, g, b) < 18 && (r > 225 || r < 35);
};

/** Colors from theme-color and brand-ish CSS variables; neutrals (near white/black) skipped. */
function findColors(html: string) {
  const found: string[] = [];
  const theme = meta(html, "theme-color");
  if (theme && HEX.test(theme)) found.push(toHex6(theme.match(HEX)![0]));
  for (const m of html.matchAll(/--[\w-]*(?:brand|primary|accent|secondary|button|theme)[\w-]*\s*:\s*(#[0-9a-f]{3,6})\b/gi)) found.push(toHex6(m[1]));
  const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const out: string[] = [];
  for (const c of found) {
    if (isNeutral(c)) continue;
    // Near-identical shades (e.g. #00e5ff and #05e6fa) count once.
    if (out.some((o) => Math.hypot(...rgb(o).map((v, i) => v - rgb(c)[i])) < 60)) continue;
    out.push(c);
  }
  return out.slice(0, 3);
}

/** Product name from a sitemap image title ("boAt Stone Grenade | Bluetooth Speakers…") or the URL slug. */
function productName(title: string | undefined, url: string) {
  const t = title ? decode(title).split(/\s+\|\s+/)[0].trim() : "";
  if (t.length >= 3 && t.length <= 90) return t;
  const slug = new URL(url).pathname.split("/").filter(Boolean).pop() ?? "";
  return slug.replace(/[-_]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase()).trim();
}

const PRODUCT_PATH = /\/products?\/[^/?#]+\/?$/i;

function jsonLdProduct(html: string, pageUrl: string): Product | null {
  for (const m of html.matchAll(/<script[^>]+application\/ld\+json[^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      const j = JSON.parse(m[1]);
      const items = (Array.isArray(j) ? j : j["@graph"] ?? [j]) as any[];
      for (const it of items) {
        const type = it?.["@type"];
        if (!(type === "Product" || (Array.isArray(type) && type.includes("Product"))) || !it.name) continue;
        const offer = Array.isArray(it.offers) ? it.offers[0] : it.offers;
        const raw = offer?.price ?? offer?.lowPrice;
        const price = Number(raw);
        const img = Array.isArray(it.image) ? it.image[0] : typeof it.image === "object" ? it.image?.url : it.image;
        return {
          name: productName(String(it.name), pageUrl),
          type: String(it.category ?? ""),
          tags: [],
          price: raw != null && price > 0 ? price : null,
          currency: String(offer?.priceCurrency ?? ""),
          imageUrl: img ? String(img) : null,
          url: pageUrl,
        };
      }
    } catch {
      /* malformed JSON-LD */
    }
  }
  return null;
}

export async function crawlWebsite(startUrl: string, opts: { homepageOnly?: boolean } = {}): Promise<BrandInfo> {
  const start = new URL(startUrl);
  const base = new URL(start.origin);
  let requests = 0;
  let rateLimited = false;
  const maxRequests = opts.homepageOnly ? 2 : MAX_REQUESTS;
  const get = async (url: string, ms = 7000) => {
    if (requests >= maxRequests || rateLimited) return null;
    requests++;
    try {
      const res = await fetch(url, { headers: { "user-agent": UA, accept: "text/html,application/json,application/xml" }, signal: AbortSignal.timeout(ms), redirect: "follow" });
      if (res.status === 429) {
        rateLimited = true;
        return null;
      }
      if (!res.ok) return null;
      return await res.text();
    } catch {
      return null;
    }
  };

  const robotsTxt = await get(`${base.origin}/robots.txt`, 4000);
  const disallow = robotsTxt ? parseRobots(robotsTxt) : [];
  const allowed = (u: string) => robotsAllows(disallow, new URL(u).pathname);

  const info: BrandInfo = {
    url: base.origin,
    name: null,
    description: null,
    heroClaims: [],
    categories: [],
    priceRange: null,
    products: [],
    productSource: null,
    logoUrl: null,
    colors: [],
    toneWords: [],
    youtubeLinks: [],
    pagesFetched: 0,
    requests: 0,
    isShopify: false,
    blocked: false,
    rateLimited: false,
  };

  const home = allowed(base.toString()) ? await get(base.toString()) : null;
  info.blocked = !home;
  const texts: string[] = [];
  if (home) {
    info.pagesFetched++;
    info.name = meta(home, "og:site_name") ?? (stripTags(home.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? "").split(/[|\-–]/)[0].trim() || null);
    info.description = meta(home, "description") ?? meta(home, "og:description");
    info.heroClaims = headings(home).slice(0, 8);
    info.logoUrl = findLogo(home, base);
    info.colors = findColors(home);
    texts.push(...info.heroClaims, info.description ?? "");
    const yt = home.match(/https?:\/\/(?:www\.)?(?:youtube\.com\/(?:@[\w.\-%]+|channel\/UC[\w-]{22}|c\/[\w.\-%]+|user\/[\w.\-]+)|youtu\.be\/[\w-]{11})/gi) ?? [];
    info.youtubeLinks = [...new Set(yt)];
    info.isShopify = /cdn\.shopify\.com|Shopify\.theme/i.test(home);
  }
  if (opts.homepageOnly) return finish(info, home, texts, requests, rateLimited);

  // A pasted product link is read first, so that exact product is in the kit.
  if (PRODUCT_PATH.test(start.pathname) && allowed(start.toString())) {
    const page = await get(start.toString());
    const p = page ? jsonLdProduct(page, start.toString()) : null;
    if (p) {
      info.products.push(p);
      info.productSource = "json-ld";
    }
  }

  // 1. Shopify catalog.
  if (allowed(`${base.origin}/products.json`)) {
    const pj = await get(`${base.origin}/products.json?limit=250`);
    try {
      const data = pj ? JSON.parse(pj) : null;
      if (Array.isArray(data?.products) && data.products.length) {
        info.isShopify = true;
        info.productSource = "products.json";
        const currency = home && /₹|\bINR\b|\bRs\.?\s?\d/.test(home) ? "INR" : "";
        info.products.push(
          ...data.products.slice(0, MAX_PRODUCTS).map((p: any) => {
            const prices = (p.variants ?? []).map((v: any) => Number(v.price)).filter((n: number) => n > 0);
            return {
              name: productName(String(p.title ?? ""), `${base.origin}/products/${p.handle ?? ""}`),
              type: String(p.product_type ?? ""),
              tags: (Array.isArray(p.tags) ? p.tags : String(p.tags ?? "").split(",")).map((t: string) => t.trim()).filter(Boolean).slice(0, 8),
              price: prices.length ? Math.min(...prices) : null,
              currency,
              imageUrl: p.images?.[0]?.src ?? null,
              url: p.handle ? `${base.origin}/products/${p.handle}` : null,
            };
          }),
        );
      }
    } catch {
      /* not JSON, not Shopify */
    }
  }

  // 2. Sitemap product URLs (newest last in Shopify sitemaps, so we take from the end).
  if (info.products.length < 2) {
    const fromSitemap: Product[] = [];
    const sm = allowed(`${base.origin}/sitemap.xml`) ? await get(`${base.origin}/sitemap.xml`) : null;
    if (sm) {
      let xml = sm;
      if (/<sitemapindex/i.test(sm)) {
        const children = [...sm.matchAll(/<loc>([^<]+)<\/loc>/gi)].map((m) => decode(m[1])).filter((u) => /product/i.test(u));
        const child = children[children.length - 1];
        xml = child && allowed(child) ? ((await get(child)) ?? "") : "";
      }
      for (const block of xml.match(/<url>[\s\S]*?<\/url>/gi) ?? []) {
        const loc = decode(block.match(/<loc>([^<]+)<\/loc>/i)?.[1] ?? "");
        if (!loc || !PRODUCT_PATH.test(new URL(loc, base).pathname)) continue;
        const image = block.match(/<image:loc>([^<]+)<\/image:loc>/i)?.[1];
        const title = block.match(/<image:title>([^<]+)<\/image:title>/i)?.[1];
        fromSitemap.push({ name: productName(title, loc), type: "", tags: [], price: null, currency: "", imageUrl: image ? decode(image) : null, url: loc });
      }
    }
    if (fromSitemap.length) {
      info.productSource ??= "sitemap";
      info.products.push(...fromSitemap.slice(-MAX_PRODUCTS).reverse());
    }
  }

  // 3. JSON-LD on product pages: fills prices (and finds products when nothing else did).
  const needPrice = info.products.filter((p) => p.price == null && p.url && allowed(p.url));
  // Homepage product links are only used when nothing else found products.
  const candidates = needPrice.length
    ? needPrice
    : !info.products.length && home
      ? [...new Set([...home.matchAll(/href=["']([^"'#?]+)["']/gi)].map((m) => abs(m[1], base)).filter((u): u is string => !!u && u.startsWith(base.origin) && PRODUCT_PATH.test(new URL(u).pathname)))]
          .slice(0, MAX_PRODUCTS)
          .map((url) => ({ url }) as Pick<Product, "url">)
      : [];
  for (const c of candidates) {
    if (rateLimited || requests >= maxRequests) break;
    const page = await get(c.url!, 6000);
    if (!page) continue;
    info.pagesFetched++;
    const p = jsonLdProduct(page, c.url!);
    if (!p) continue;
    const existing = info.products.find((x) => x.url === c.url);
    if (existing) Object.assign(existing, { price: p.price, currency: p.currency || existing.currency, imageUrl: existing.imageUrl ?? p.imageUrl });
    else {
      info.products.push(p);
      info.productSource ??= "json-ld";
    }
  }

  return finish(info, home, texts, requests, rateLimited);
}

function finish(info: BrandInfo, home: string | null, texts: string[], requests: number, rateLimited: boolean) {
  const seen = new Set<string>();
  info.products = info.products.filter((p) => p.name && !seen.has(p.name.toLowerCase()) && seen.add(p.name.toLowerCase())).slice(0, MAX_PRODUCTS);
  const cat = new Map<string, number>();
  for (const p of info.products) if (p.type) cat.set(p.type, (cat.get(p.type) ?? 0) + 1);
  info.categories = [...cat.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([name, count]) => ({ name, count }));
  const priced = info.products.filter((p) => p.price != null);
  if (priced.length) {
    const prices = priced.map((p) => p.price!);
    info.priceRange = { min: Math.min(...prices), max: Math.max(...prices), currency: priced[0].currency };
  }
  info.toneWords = toneWords(texts.concat(info.products.map((p) => p.name)));
  info.requests = requests;
  info.rateLimited = rateLimited;
  void home;
  return info;
}

const STOP = new Set(
  "the and for with your you our are from this that have has was not but all can will more into get its it's out new shop now one only best just what when how why who about their them they his her any each also very most make made than then off up use using per over buy sale cart free home view collection collections products product account login sign search menu close add items item price rs inr".split(
    " ",
  ),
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

const NOT_BRAND_SITE = /youtube|youtu\.be|instagram|facebook|fb\.me|twitter|x\.com|linkedin|wa\.me|whatsapp|bit\.ly|linktr\.ee|t\.me|amzn|amazon|flipkart|myntra|nykaa|meesho|ajio|play\.google|apps\.apple|spotify|tiktok|pinterest|snapchat|google\.com|goo\.gl|forms\.gle|tinyurl|cutt\.ly|shorturl|rb\.gy|is\.gd|ow\.ly|buff\.ly|lnkd\.in|rebrand\.ly|bitly|linkin\.bio|beacons\.ai|bio\.link|taplink|hoo\.be|wa\.link/i;

/** Pulls the first non-social website link out of a channel description. */
export function websiteFromText(text: string): string | null {
  for (const m of text.matchAll(/https?:\/\/[^\s)"'<>]+/gi)) {
    if (NOT_BRAND_SITE.test(m[0])) continue;
    const n = normalizeUrl(m[0]);
    if (n) return new URL(n).origin;
  }
  return null;
}

const SHORTENER = /shorturl|bit\.ly|bitly|rb\.gy|is\.gd|ow\.ly|buff\.ly|tinyurl|cutt\.ly|rebrand\.ly|goo\.gl/i;

/**
 * Some brands only link their store through short links. Follows up to 3 of the most-used
 * ones (one request each, to the shortener only) and returns the brand site they lead to.
 */
export async function websiteFromShortLinks(links: string[]): Promise<string | null> {
  const counts = new Map<string, number>();
  for (const l of links) if (SHORTENER.test(l)) counts.set(l, (counts.get(l) ?? 0) + 1);
  const top = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([l]) => l);
  const found = new Map<string, number>();
  for (const l of top) {
    try {
      // Up to 3 hops, since shorteners often bounce http → https on themselves first.
      let url = l;
      for (let hop = 0; hop < 3 && SHORTENER.test(new URL(url).hostname); hop++) {
        const res = await fetch(url, { method: "HEAD", redirect: "manual", headers: { "user-agent": UA }, signal: AbortSignal.timeout(5000) });
        const loc = res.headers.get("location");
        if (!loc) break;
        url = new URL(loc, url).toString();
      }
      if (SHORTENER.test(new URL(url).hostname) || NOT_BRAND_SITE.test(url)) continue;
      const origin = new URL(url).origin;
      found.set(origin, (found.get(origin) ?? 0) + 1);
    } catch {
      /* dead link */
    }
  }
  return [...found.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

/**
 * The YouTube API doesn't expose a channel's About links, so we use the brand site most linked
 * across recent video descriptions (needs at least 2 videos linking it).
 */
export function websiteFromVideos(descriptions: string[]): string | null {
  const counts = new Map<string, number>();
  const origins = new Map<string, string>(); // host without www → origin as the brand links it
  for (const d of descriptions) {
    const hosts = new Set<string>();
    for (const m of d.matchAll(/https?:\/\/[^\s)"'<>]+/gi)) {
      if (NOT_BRAND_SITE.test(m[0])) continue;
      const n = normalizeUrl(m[0]);
      if (!n) continue;
      const u = new URL(n);
      const key = u.hostname.replace(/^www\./, "");
      if (!origins.has(key)) origins.set(key, u.origin);
      hosts.add(key);
    }
    for (const h of hosts) counts.set(h, (counts.get(h) ?? 0) + 1);
  }
  const [best] = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  if (!best || best[1] < 2) return null;
  return origins.get(best[0])!;
}
