import { getCachedAnalysis, setCachedAnalysis } from "@/lib/cache";
import { analyzeReviews, cleanReviews, findRepeatedPhrasing, mentionCounts, themeShares, type ReviewFindings } from "./reviews";
import { loadCompetitor, loadPress, loadSitemap, loadStoreData, loadYoutube, type PressItem, type SitemapData, type StoreData, type YoutubeData } from "./sources";
import { evidenceOptions, ruleBasedHypotheses, writeInsights, type Hypothesis, type Question } from "./insights";

export type CompetitorRow = { query: string; name: string; url: string; n: number; lowShare: number; from: string | null; to: string | null; replied: number; themes: { key: string; share: number }[] };

export type CompanyReport = {
  id: string;
  createdAt: string;
  store: Omit<StoreData, "reviews" | "notes">;
  findings: ReviewFindings;
  competitors: CompetitorRow[];
  competitorMentions: { name: string; count: number }[];
  youtube: YoutubeData | null;
  sitemap: SitemapData | null;
  press: PressItem[];
  hypotheses: Hypothesis[];
  hypothesesSource: "llm" | "rules";
  questions: Question[];
  notes: string[];
};

const MAX_COMPETITORS = 3;
export const MIN_REVIEWS = 10;

export class NotEnoughData extends Error {}

export function parseVs(vs?: string | null) {
  return (vs ?? "").split(",").map((s) => s.trim()).filter(Boolean).slice(0, MAX_COMPETITORS);
}

export async function getCompanyReport(id: string, opts: { vs?: string | null; yt?: string | null; fresh?: boolean }): Promise<CompanyReport> {
  const vs = parseVs(opts.vs);
  const yt = opts.yt?.trim() || null;
  const key = `co-${id}-${vs.join(",").toLowerCase()}-${(yt ?? "").toLowerCase()}`;
  if (!opts.fresh) {
    const hit = await getCachedAnalysis<CompanyReport>(key);
    if (hit) return hit;
  }

  const store = await loadStoreData(id);
  const notes = [...store.notes];
  if (store.reviews.length < MIN_REVIEWS) {
    throw new NotEnoughData(`${store.name} has only ${store.reviews.length} written reviews in English on the stores in India. A report needs at least ${MIN_REVIEWS}, so it wouldn't be reliable.`);
  }

  const findings = analyzeReviews(store.reviews);
  const [competitorData, youtube, sitemap, press] = await Promise.all([
    Promise.all(vs.map((q) => loadCompetitor(q).catch(() => null))),
    loadYoutube(yt, store.website, notes).catch((e: Error) => {
      notes.push(`YouTube could not be read: ${e.message}`);
      return null;
    }),
    loadSitemap(store.website, notes),
    loadPress(store.name, store.fullTitle, notes),
  ]);

  const competitors: CompetitorRow[] = [];
  competitorData.forEach((c, i) => {
    if (!c || !c.reviews.length) {
      notes.push(`Couldn't find reviews for "${vs[i]}" on Google Play.`);
      return;
    }
    const rep = findRepeatedPhrasing(c.reviews);
    const clean = c.reviews.filter((r) => !rep.flagged.has(r));
    const low = clean.filter((r) => r.stars <= 2);
    const dates = c.reviews.map((r) => r.date.slice(0, 10)).sort();
    competitors.push({
      query: c.query,
      name: c.name,
      url: c.url,
      n: clean.length,
      lowShare: clean.length ? Math.round((100 * low.length) / clean.length) : 0,
      from: dates[0] ?? null,
      to: dates.at(-1) ?? null,
      replied: clean.length ? Math.round((100 * clean.filter((r) => r.replied).length) / clean.length) : 0,
      themes: themeShares(low).map((t) => ({ key: t.key, share: t.share })),
    });
  });

  const options = evidenceOptions(findings, youtube);
  let hypotheses: Hypothesis[] = [];
  let questions: Question[] = [];
  let hypothesesSource: CompanyReport["hypothesesSource"] = "llm";
  const written = await writeInsights(store, findings, youtube, options).catch((e) => {
    console.error("company insights failed", e);
    return null;
  });
  if (written) {
    hypotheses = written.hypotheses;
    questions = written.questions;
  } else {
    hypotheses = ruleBasedHypotheses(findings, options);
    hypothesesSource = "rules";
    notes.push("The AI writer was busy, so the hypotheses below are simple rule-based ones. Re-run for a fuller set.");
  }

  const { reviews, notes: _n, ...storeMeta } = store;
  void _n;
  const report: CompanyReport = {
    id,
    createdAt: new Date().toISOString(),
    store: storeMeta,
    findings,
    competitors,
    competitorMentions: mentionCounts(cleanReviews(reviews), competitors.map((c) => c.name.split(/[:\-–|]/)[0].trim().split(" ")[0])),
    youtube,
    sitemap,
    press,
    hypotheses,
    hypothesesSource,
    questions,
    notes,
  };
  await setCachedAnalysis(key, report);
  return report;
}
