import { z } from "zod";
import { complete } from "./llm-provider";
import type { BrandInfo, Product } from "./website";
import type { ChannelStats, VideoStat } from "./stats";

const SYSTEM = `You are a YouTube strategist for Indian consumer brands.
Rules:
- Use only the data provided in the user message, not your own knowledge of the brand. If something is missing, say "not available".
- Never invent metrics, products, prices or dates.
- Do not write any numerals or percentages in your own words. The app shows all numbers itself. Product names and prices may only be copied exactly from the data.
- Write for an Indian brand audience: plain, direct, practical.
- Use Hinglish only if the brand's own top titles use it; otherwise write in English.
- Return only valid JSON matching the requested shape, with no commentary.`;

const Point = z.object({ point: z.string().min(5), evidence: z.array(z.string()).default([]) });
const Idea = z.object({
  name: z.string().min(2),
  format: z.enum(["Short", "long-form", "ad"]),
  hook: z.string().min(5),
  script: z.string().min(40),
  product: z.string().default("not available"),
  builds_on: z.number().int().min(1).max(3).nullable().default(null),
  confidence: z.enum(["backed by your data", "partly backed", "new bet"]),
});
const Output = z.object({
  brand_category: z.string().default("not available"),
  working: z.array(Point).default([]),
  not_working: z.array(Point).default([]),
  ideas: z.array(Idea).min(1),
});

export type AnalysisPoint = { point: string; evidence: string[] };
export type CampaignIdea = z.infer<typeof Idea> & { id: string; buildsOnText: string | null };
export type LlmResult = { brandCategory: string; working: AnalysisPoint[]; notWorking: AnalysisPoint[]; ideas: CampaignIdea[]; dropped: number };

const r2 = (n: number | null) => (n == null ? null : Math.round(n * 100) / 100);

function videoBrief(v: VideoStat) {
  return {
    id: v.id,
    format: v.isShort ? "Short" : "long-form",
    title: v.title,
    description: v.description.slice(0, 300),
    lift_vs_median: r2(v.lift),
    published: v.publishedAt.slice(0, 10),
  };
}

function buildPrompt(brandName: string, brand: BrandInfo | null, stats: ChannelStats | null, products: Product[]) {
  const data = {
    brand_name: brandName,
    // Real products from the brand kit (the only products ideas may name).
    products: products.length ? products.map((p) => ({ name: p.name, price: p.price ?? "not available", currency: p.price != null ? p.currency || "not available" : undefined })) : "not available",
    website: brand?.blocked
      ? "not available (the site blocked automated reading)"
      : brand
      ? {
          url: brand.url,
          description: brand.description ?? "not available",
          hero_claims: brand.heroClaims,
          product_categories: brand.categories.map((c) => c.name),
          price_range: brand.priceRange ?? "not available",
          tone_words: brand.toneWords,
        }
      : "not available",
    youtube: stats
      ? {
          videos_analysed: stats.videoCount,
          shorts: { count: stats.shorts.count, median_views: stats.shorts.medianViews },
          long_form: { count: stats.longForm.count, median_views: stats.longForm.medianViews },
          uploads_per_week: r2(stats.cadence.perWeek),
          best_day: stats.bestDay,
          title_features: stats.titleFeatures.map((f) => ({ ...f, withMedianLift: r2(f.withMedianLift), withoutMedianLift: r2(f.withoutMedianLift) })),
          sample_warnings: stats.warnings,
          top_5_by_lift: stats.top.map(videoBrief),
          bottom_5_by_lift: stats.bottom.map(videoBrief),
        }
      : "not available (no YouTube channel found)",
  };
  const hasVideos = !!stats && stats.top.length > 0;
  const ask = hasVideos
    ? `Return JSON:
{
  "brand_category": "short category label, e.g. men's grooming",
  "working": [ { "point": "...", "evidence": ["videoId", "videoId"] } ],        // exactly 3, each citing at least 2 video IDs from the data
  "not_working": [ { "point": "...", "evidence": ["videoId", "videoId"] } ],    // exactly 3, each citing at least 2 video IDs from the data
  "ideas": [ {
    "name": "...",
    "format": "Short" | "long-form" | "ad",
    "hook": "the first 3 seconds, written out word for word",
    "script": "30-45 seconds of spoken script, plain sentences, no stage directions or timestamps",
    "product": "exact product name from the data, or \\"not available\\"",
    "builds_on": 1 | 2 | 3,   // which "working" point this builds on
    "confidence": "backed by your data" | "partly backed" | "new bet"
  } ]   // exactly 3
}`
    : `There is no YouTube video data. Return JSON with "working": [] and "not_working": [] and:
{
  "brand_category": "short category label",
  "working": [], "not_working": [],
  "ideas": [ { "name": "...", "format": "Short" | "long-form" | "ad", "hook": "first 3 seconds, word for word", "script": "30-45 seconds of spoken script, plain sentences, no stage directions or timestamps", "product": "exact product name from the data, or \\"not available\\"", "builds_on": null, "confidence": "partly backed" | "new bet" } ]   // exactly 3
}`;
  return `DATA:\n${JSON.stringify(data, null, 1)}\n\n${ask}`;
}

function safeJson(text: string): unknown {
  try {
    return extractJson(text);
  } catch {
    return null;
  }
}

function extractJson(text: string) {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
  const body = fenced ? fenced[1] : text;
  const start = body.indexOf("{");
  const end = body.lastIndexOf("}");
  return JSON.parse(body.slice(start, end + 1));
}

/** Drops sentences that contain a number not present in the data we sent. */
function scrubNumbers(text: string, allowed: Set<string>) {
  const sentences = text.match(/[^.!?\n]+[.!?]*\s*/g) ?? [text];
  return sentences
    .filter((s) => (s.match(/\d+(?:[.,]\d+)?/g) ?? []).every((n) => allowed.has(n)))
    .join("")
    .trim();
}

export async function runAnalysis(brandName: string, brand: BrandInfo | null, stats: ChannelStats | null, products: Product[]): Promise<LlmResult> {
  const prompt = buildPrompt(brandName, brand, stats, products);
  const allowed = new Set(prompt.match(/\d+(?:[.,]\d+)?/g) ?? []);

  // One call per input; output that fails validation isn't cached, so a later run can try again.
  const valid = (text: string) => Output.safeParse(safeJson(text)).success;
  const text = await complete(SYSTEM, [{ role: "user", content: prompt }], { purpose: "analysis", json: true, accept: valid });
  const result = Output.safeParse(safeJson(text));
  if (!result.success) throw new Error(`LLM returned invalid JSON: ${result.error.message.slice(0, 300)}`);
  const parsed = result.data;

  const known = new Set(stats?.videos.map((v) => v.id) ?? []);
  let dropped = 0;
  const cleanPoints = (pts: z.infer<typeof Point>[]) =>
    pts
      .map((p) => ({ point: scrubNumbers(p.point, allowed), evidence: [...new Set(p.evidence)] }))
      .filter((p) => {
        // A point stays only if every cited ID is real and there are at least two of them.
        const ok = p.point.length > 0 && p.evidence.length >= 2 && p.evidence.every((id) => known.has(id));
        if (!ok) dropped++;
        return ok;
      })
      .slice(0, 3);

  const working = cleanPoints(parsed.working);
  const notWorking = cleanPoints(parsed.not_working);
  const productNames = new Set(products.map((p) => p.name.toLowerCase()));

  const ideas: CampaignIdea[] = parsed.ideas.slice(0, 3).map((i, idx) => {
    const builds = i.builds_on && working[i.builds_on - 1] ? i.builds_on : null;
    return {
      ...i,
      id: `idea-${idx + 1}`,
      hook: scrubNumbers(i.hook, allowed) || i.hook.replace(/\d/g, ""),
      script: scrubNumbers(i.script, allowed),
      // A product the site doesn't list is not shown as if it were real.
      product: productNames.has(i.product.toLowerCase()) ? i.product : "not available",
      builds_on: builds,
      buildsOnText: builds ? working[builds - 1].point : null,
      // "Backed by your data" needs a surviving evidence point to lean on.
      confidence: !builds && i.confidence === "backed by your data" ? "partly backed" : i.confidence,
    };
  });

  return { brandCategory: parsed.brand_category, working, notWorking, ideas, dropped };
}
