// Public data for a company report. Free sources only. Each source can fail on its own;
// failures become plain notes on the page. Nothing here works around bot protection.
import gplay from "google-play-scraper";
import store from "app-store-scraper";
import { channelByHandle, newTracker, parseYouTubeRef, recentVideos, resolveRef } from "@/lib/youtube";
import { computeStats } from "@/lib/stats";
import { crawlWebsite, parseRobots, robotsAllows } from "@/lib/website";
import type { Review } from "./reviews";

const UA = "Mozilla/5.0 (compatible; MorningCallBot/0.1; +brand analysis on user request)";
const COUNTRY = "in";
const MAIN_REVIEWS = 1000;
const IOS_PAGES = 10;
const COMPETITOR_REVIEWS = 300;
const MAX_SITEMAP_FILES = 4;

const withTimeout = <T,>(p: Promise<T>, ms: number): Promise<T> =>
  Promise.race([p, new Promise<T>((_, rej) => setTimeout(() => rej(new Error("timed out")), ms))]);

export type AppCandidate = { id: string; store: "play" | "ios"; title: string; developer: string; icon: string | null; score: number | null };

/** "com.x.y", a Play link or an App Store link, when someone pastes one instead of a name. */
export function parseStoreRef(input: string): string | null {
  const t = input.trim();
  const play = t.match(/play\.google\.com\/store\/apps\/details\?(?:.*&)?id=([\w.]+)/i);
  if (play) return play[1];
  const ios = t.match(/apps\.apple\.com\/.*\/id(\d+)/i);
  if (ios) return `ios-${ios[1]}`;
  if (/^[a-z][\w]*(\.[\w]+){1,}$/i.test(t) && !/\.(com|in|io|co|org|net|app)$/i.test(t)) return t;
  return null;
}

export async function findApps(term: string): Promise<AppCandidate[]> {
  const [play, ios] = await Promise.all([
    withTimeout(gplay.search({ term, country: COUNTRY, num: 5 }), 15000).catch(() => []),
    withTimeout(store.search({ term, country: COUNTRY, num: 3 }), 15000).catch(() => []) as Promise<any[]>,
  ]);
  const playApps: AppCandidate[] = (play as any[]).map((a) => ({ id: a.appId, store: "play", title: a.title, developer: a.developer, icon: a.icon ?? null, score: a.score ?? null }));
  const seen = new Set(playApps.map((a) => a.title.toLowerCase()));
  const iosApps: AppCandidate[] = ios
    .filter((a) => !seen.has(String(a.title).toLowerCase()))
    .map((a) => ({ id: `ios-${a.id}`, store: "ios", title: a.title, developer: a.developer, icon: a.icon ?? null, score: a.score ?? null }));
  return [...playApps, ...iosApps].slice(0, 6);
}

const GENERIC = new Set("private limited pvt ltd llp inc india technologies technology tech apps app labs solutions services online store company group buy sell used items with the and for".split(" "));
const tokens = (s: string) => s.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter((w) => w.length >= 4 && !GENERIC.has(w));

/** Finds the iOS twin of a Play app: it must share a distinctive word in the developer's name. */
async function matchIos(title: string, developer: string) {
  const short = title.split(/[:\-–|]/)[0].trim();
  const results = (await withTimeout(store.search({ term: title, country: COUNTRY, num: 8 }), 12000).catch(() => [])) as any[];
  const dev = new Set(tokens(developer));
  const hit = results.find((a) => tokens(String(a.developer)).some((w) => dev.has(w)) || (String(a.title).toLowerCase().startsWith(short.toLowerCase()) && tokens(`${a.developer} ${a.title}`).some((w) => dev.has(w))));
  return hit ? { id: Number(hit.id), title: String(hit.title), developer: String(hit.developer), score: hit.score ?? null, ratings: hit.reviews ?? null, url: String(hit.url) } : null;
}

export type StoreData = {
  name: string;
  fullTitle: string;
  developer: string;
  description: string;
  icon: string | null;
  website: string | null;
  play: { id: string; url: string; score: number | null; ratings: number | null; installs: string | null; maxInstalls: number | null; released: string | null } | null;
  ios: { id: number; url: string; title: string; score: number | null; ratings: number | null } | null;
  reviews: Review[];
  otherLanguages: { lang: string; count: number }[];
  notes: string[];
};

async function iosReviews(id: number, notes: string[]) {
  const out: Review[] = [];
  for (let page = 1; page <= IOS_PAGES; page++) {
    const batch = (await withTimeout(store.reviews({ id, country: COUNTRY, page, sort: store.sort.RECENT }), 8000).catch(() => null)) as any[] | null;
    if (batch === null) {
      notes.push("App Store reviews stopped loading part way, so the iOS sample may be short.");
      break;
    }
    if (!batch.length) break;
    for (const r of batch) out.push({ stars: r.score, date: new Date(r.updated).toISOString(), text: `${r.title ? `${r.title}: ` : ""}${r.text ?? ""}`, replied: null, store: "ios" });
  }
  if (!out.length) notes.push("Apple's review feed returned no written reviews this time, so iOS reviews are missing from the findings. Re-run later to include them.");
  return out;
}

export async function loadStoreData(id: string): Promise<StoreData> {
  const notes: string[] = [];
  if (id.startsWith("ios-")) {
    const num = Number(id.slice(4));
    const a = (await withTimeout(store.app({ id: num, country: COUNTRY }), 15000)) as any;
    return {
      name: String(a.title).split(/[:\-–|]/)[0].trim(),
      fullTitle: String(a.title),
      developer: a.developer,
      description: a.description ?? "",
      icon: a.icon ?? null,
      website: a.developerWebsite ?? null,
      play: null,
      ios: { id: num, url: a.url, title: a.title, score: a.score ?? null, ratings: a.reviews ?? null },
      reviews: await iosReviews(num, notes),
      otherLanguages: [],
      notes: [...notes, "No Google Play listing was checked, because you picked an App Store app."],
    };
  }

  const m = (await withTimeout(gplay.app({ appId: id, country: COUNTRY }), 15000)) as any;
  const res = (await withTimeout(gplay.reviews({ appId: id, country: COUNTRY, lang: "en", sort: (gplay.sort as any).NEWEST, num: MAIN_REVIEWS, paginate: false }), 25000).catch(() => null)) as any;
  if (!res) notes.push("Google Play reviews did not load this time. Re-run the report.");
  const reviews: Review[] = (res?.data ?? []).map((r: any) => ({ stars: r.score, date: new Date(r.date).toISOString(), text: r.text ?? "", replied: !!r.replyText, store: "play" as const }));

  const [iosMeta, otherLanguages] = await Promise.all([
    matchIos(m.title, m.developer).catch(() => null),
    Promise.all(
      ["hi", "kn", "ta", "te"].map(async (lang) => {
        const r = (await withTimeout(gplay.reviews({ appId: id, country: COUNTRY, lang, sort: (gplay.sort as any).NEWEST, num: 40, paginate: false }), 8000).catch(() => null)) as any;
        const list: any[] = r?.data ?? [];
        // Play can fall back to other languages, so only count text actually written in a regional script.
        return { lang, count: list.filter((x) => /[ऀ-෿]/.test(x.text ?? "")).length };
      }),
    ),
  ]);
  if (!iosMeta) notes.push("No matching App Store app was found by developer name, so iOS reviews are not included.");
  const ios = iosMeta ? await iosReviews(iosMeta.id, notes) : [];

  return {
    name: String(m.title).split(/[:\-–|]/)[0].trim(),
    fullTitle: String(m.title),
    developer: m.developer,
    description: m.description ?? "",
    icon: m.icon ?? null,
    website: m.developerWebsite ?? null,
    play: { id, url: m.url ?? `https://play.google.com/store/apps/details?id=${id}`, score: m.score ?? null, ratings: m.ratings ?? null, installs: m.installs ?? null, maxInstalls: m.maxInstalls ?? null, released: m.released ?? null },
    ios: iosMeta ? { id: iosMeta.id, url: iosMeta.url, title: iosMeta.title, score: iosMeta.score, ratings: iosMeta.ratings } : null,
    reviews: [...reviews, ...ios],
    otherLanguages,
    notes,
  };
}

export type CompetitorData = { query: string; name: string; id: string; url: string; score: number | null; ratings: number | null; reviews: Review[] };

export async function loadCompetitor(query: string): Promise<CompetitorData | null> {
  const results = (await withTimeout(gplay.search({ term: query, country: COUNTRY, num: 3 }), 12000).catch(() => [])) as any[];
  const hit = results[0];
  if (!hit) return null;
  const res = (await withTimeout(gplay.reviews({ appId: hit.appId, country: COUNTRY, lang: "en", sort: (gplay.sort as any).NEWEST, num: COMPETITOR_REVIEWS, paginate: false }), 15000).catch(() => null)) as any;
  return {
    query,
    name: hit.title,
    id: hit.appId,
    url: hit.url ?? `https://play.google.com/store/apps/details?id=${hit.appId}`,
    score: hit.score ?? null,
    ratings: null,
    reviews: (res?.data ?? []).map((r: any) => ({ stars: r.score, date: new Date(r.date).toISOString(), text: r.text ?? "", replied: !!r.replyText, store: "play" as const })),
  };
}

export type YoutubeData = {
  id: string;
  title: string;
  handle: string | null;
  subscribers: number | null;
  sampled: number;
  sampledViews: number;
  medianViews: number | null;
  likeRate: number | null;
  from: string | null;
  to: string | null;
  regionalTitles: number;
  top: { id: string; title: string; views: number; likes: number | null; date: string }[];
  low: { id: string; title: string; views: number; likes: number | null; date: string }[];
  viewsFarAboveSubs: boolean;
};

export async function loadYoutube(handleOrLink: string | null, website: string | null, notes: string[]): Promise<YoutubeData | null> {
  const q = newTracker();
  let ref = handleOrLink ? parseYouTubeRef(handleOrLink) : null;
  if (handleOrLink && !ref && /^[\w.\-]{3,}$/.test(handleOrLink)) ref = { kind: "handle", value: `@${handleOrLink}` };
  if (!ref && website) {
    const site = await withTimeout(crawlWebsite(website, { homepageOnly: true }), 10000).catch(() => null);
    for (const link of site?.youtubeLinks ?? []) {
      ref = parseYouTubeRef(link);
      if (ref) break;
    }
  }
  if (!ref) {
    notes.push("No YouTube channel was found on the company's website. Add its @handle to include one.");
    return null;
  }
  const ch = ref.kind === "handle" ? await channelByHandle(q, ref.value) : await resolveRef(q, ref);
  if (!ch) {
    notes.push("That YouTube channel could not be found. Check the @handle.");
    return null;
  }
  const videos = await recentVideos(q, ch.uploadsPlaylist);
  const stats = computeStats(videos);
  const views = videos.reduce((s, v) => s + v.views, 0);
  const likes = videos.reduce((s, v) => s + (v.likes ?? 0), 0);
  const byViews = [...videos].sort((a, b) => b.views - a.views);
  const row = (v: (typeof videos)[number]) => ({ id: v.id, title: v.title, views: v.views, likes: v.likes, date: v.publishedAt.slice(0, 10) });
  const dates = videos.map((v) => v.publishedAt.slice(0, 10)).sort();
  return {
    id: ch.id,
    title: ch.title,
    handle: ch.handle,
    subscribers: ch.subscribers,
    sampled: videos.length,
    sampledViews: views,
    medianViews: stats.medianViews,
    likeRate: views ? likes / views : null,
    from: dates[0] ?? null,
    to: dates.at(-1) ?? null,
    regionalTitles: videos.filter((v) => /[ऀ-෿]/.test(v.title)).length,
    top: byViews.slice(0, 5).map(row),
    low: byViews.slice(-3).reverse().map(row),
    viewsFarAboveSubs: ch.subscribers != null && !!byViews[0] && byViews[0].views > Math.max(ch.subscribers, 1) * 100,
  };
}

export type SitemapData = { url: string; totalUrls: number; biggestSection: string | null; biggestCount: number; topWords: { word: string; count: number; share: number }[] };

const STOP_SLUG = new Set("the and for with new used set pro max plus black white blue grey wood wooden size model".split(" "));

async function fetchText(url: string, ms: number) {
  const res = await withTimeout(fetch(url, { headers: { "user-agent": UA }, cache: "no-store" }), ms);
  if (!res.ok) throw new Error(String(res.status));
  return res.text();
}

export async function loadSitemap(website: string | null, notes: string[]): Promise<SitemapData | null> {
  if (!website) {
    notes.push("The store listing gives no company website, so supply could not be read from a sitemap.");
    return null;
  }
  try {
    const origin = new URL(website).origin;
    const robots = await fetchText(`${origin}/robots.txt`, 5000).catch(() => "");
    const rules = parseRobots(robots);
    const declared = [...robots.matchAll(/^sitemap:\s*(\S+)/gim)].map((m) => m[1]);
    const start = declared[0] ?? `${origin}/sitemap.xml`;
    if (!robotsAllows(rules, new URL(start).pathname)) {
      notes.push("The company's robots.txt does not allow reading its sitemap, so supply was not read.");
      return null;
    }
    const first = await fetchText(start, 15000);
    const locs = (xml: string) => [...xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/g)].map((m) => m[1]);
    let urls: string[];
    if (/<sitemapindex/i.test(first)) {
      const children = locs(first).filter((u) => robotsAllows(rules, new URL(u).pathname)).slice(0, MAX_SITEMAP_FILES);
      const parts = await Promise.all(children.map((u) => fetchText(u, 10000).catch(() => "")));
      urls = parts.flatMap(locs);
    } else {
      urls = locs(first);
    }
    if (!urls.length) {
      notes.push("The company's sitemap had no readable pages.");
      return null;
    }
    const sections = new Map<string, string[]>();
    for (const u of urls) {
      const parts = new URL(u).pathname.split("/").filter(Boolean);
      const key = parts[0] ?? "(home)";
      const list = sections.get(key) ?? [];
      list.push(parts.at(-1) ?? "");
      sections.set(key, list);
    }
    const [biggest, slugs] = [...sections].sort((a, b) => b[1].length - a[1].length)[0];
    const counts = new Map<string, number>();
    for (const s of slugs) for (const w of new Set(s.toLowerCase().split(/[-_]/))) if (w.length > 2 && /^[a-z]+$/.test(w) && !STOP_SLUG.has(w)) counts.set(w, (counts.get(w) ?? 0) + 1);
    return {
      url: start,
      totalUrls: urls.length,
      biggestSection: biggest,
      biggestCount: slugs.length,
      topWords: [...counts].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([word, count]) => ({ word, count, share: Math.round((100 * count) / slugs.length) })),
    };
  } catch (e) {
    const reason = e instanceof Error ? e.message : "unknown error";
    notes.push(`The company's sitemap could not be read from our server (${reason}). It may block cloud servers, so check it by hand.`);
    return null;
  }
}

export type PressItem = { title: string; url: string; source: string; date: string };

const unescape = (s: string) => s.replace(/<!\[CDATA\[|\]\]>/g, "").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").trim();

/** Headlines only, linked to the publisher. The report doesn't read claims out of them. */
export async function loadPress(name: string, fullTitle: string, notes: string[]): Promise<PressItem[]> {
  // The words after the app's name say what it does, which keeps a common name like "Circle" on topic.
  const about = fullTitle.slice(name.length).replace(/[^\p{L}\p{N}\s]/gu, " ").trim().split(/\s+/).slice(0, 4).join(" ");
  const named = new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i");
  try {
    const xml = await fetchText(`https://news.google.com/rss/search?${new URLSearchParams({ q: `"${name}" ${about || "app"}`, hl: "en-IN", gl: "IN", ceid: "IN:en" })}`, 8000);
    return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
      .map((m) => {
        const tag = (t: string) => unescape(m[1].match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1] ?? "");
        const d = new Date(tag("pubDate"));
        return { title: tag("title"), url: tag("link"), source: tag("source"), date: Number.isNaN(d.getTime()) ? "" : d.toISOString().slice(0, 10) };
      })
      .filter((n) => named.test(n.title))
      .slice(0, 6);
  } catch {
    notes.push("News headlines could not be loaded this time.");
    return [];
  }
}
