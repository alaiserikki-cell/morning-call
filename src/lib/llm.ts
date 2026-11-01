import { z } from "zod";
import { complete } from "./llm-provider";
import { allowedNumbers, safeJson, scrubNumbers, unban } from "./llm-utils";
import type { BrandInfo, Product } from "./website";
import type { ChannelStats, VideoStat } from "./stats";

const SYSTEM = `You are a YouTube strategist for Indian consumer brands.
Rules:
- Use only the data provided in the user message, not your own knowledge of the brand. If something is missing, say "not available".
- Never invent metrics, products, prices or dates.
- Do not write any numerals or percentages in your own words. The app shows all numbers itself.
- Write for an Indian brand audience: plain, direct, practical.
- Use Hinglish only if the brand's own top titles use it; otherwise write in English.
- Return only valid JSON matching the requested shape, with no commentary.`;

const Point = z.object({ name: z.string().default(""), point: z.string().min(5), evidence: z.array(z.string()).default([]) });
const Output = z.object({
  brand_category: z.string().default("not available"),
  working: z.array(Point).default([]),
  not_working: z.array(Point).default([]),
});

/** A named pattern from the channel, with the real video IDs behind it. Cards are built from these. */
export type AnalysisPoint = { name?: string; point: string; evidence: string[] };
export type LlmResult = { brandCategory: string; working: AnalysisPoint[]; notWorking: AnalysisPoint[]; dropped: number };

/** Short name for a pattern; older cached analyses have none, so fall back to its first words. */
export const patternName = (p: AnalysisPoint) => (p.name?.trim() ? p.name.trim() : p.point.split(/\s+/).slice(0, 5).join(" "));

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
    products: products.length ? products.map((p) => p.name) : "not available",
    website: brand?.blocked
      ? "not available (the site blocked automated reading)"
      : brand
        ? {
            url: brand.url,
            description: brand.description ?? "not available",
            hero_claims: brand.heroClaims,
            tone_words: brand.toneWords,
          }
        : "not available",
    youtube: stats
      ? {
          videos_analysed: stats.videoCount,
          shorts: { count: stats.shorts.count, median_views: stats.shorts.medianViews },
          long_form: { count: stats.longForm.count, median_views: stats.longForm.medianViews },
          title_features: stats.titleFeatures.map((f) => ({ ...f, withMedianLift: r2(f.withMedianLift), withoutMedianLift: r2(f.withoutMedianLift) })),
          sample_warnings: stats.warnings,
          top_5_by_lift: stats.top.map(videoBrief),
          bottom_5_by_lift: stats.bottom.map(videoBrief),
        }
      : "not available (no YouTube channel found)",
  };
  const ask = stats?.top.length
    ? `Return JSON:
{
  "brand_category": "short category label, e.g. men's grooming",
  "working": [ { "name": "pattern name, max 5 words", "point": "one plain sentence", "evidence": ["videoId", "videoId"] } ],      // exactly 3, each citing at least 2 video IDs from the data
  "not_working": [ { "name": "pattern name, max 5 words", "point": "one plain sentence", "evidence": ["videoId", "videoId"] } ]   // exactly 3, each citing at least 2 video IDs
}
A video can support only one pattern across all six.`
    : `There is no YouTube video data. Return JSON: { "brand_category": "short category label", "working": [], "not_working": [] }`;
  return `DATA:\n${JSON.stringify(data, null, 1)}\n\n${ask}`;
}

export async function runAnalysis(brandName: string, brand: BrandInfo | null, stats: ChannelStats | null, products: Product[]): Promise<LlmResult> {
  const prompt = buildPrompt(brandName, brand, stats, products);
  const allowed = allowedNumbers(prompt);

  // One call per input; output that fails validation isn't cached, so a later run can try again.
  const valid = (text: string) => Output.safeParse(safeJson(text)).success;
  const text = await complete(SYSTEM, [{ role: "user", content: prompt }], { purpose: "analysis", json: true, accept: valid });
  const result = Output.safeParse(safeJson(text));
  if (!result.success) throw new Error(`LLM returned invalid JSON: ${result.error.message.slice(0, 300)}`);
  const parsed = result.data;

  const known = new Set(stats?.videos.map((v) => v.id) ?? []);
  const claimed = new Set<string>(); // the same video can't support two different patterns
  let dropped = 0;
  const cleanPoints = (pts: z.infer<typeof Point>[]) =>
    pts
      .map((p) => {
        const invented = p.evidence.some((id) => !known.has(id));
        const evidence = [...new Set(p.evidence)].filter((id) => !claimed.has(id));
        return { name: unban(scrubNumbers(p.name, allowed)), point: unban(scrubNumbers(p.point, allowed)), evidence, invented };
      })
      .filter((p) => {
        // A point stays only if every cited ID is real and at least two are left after de-duplication.
        const ok = !p.invented && p.point.length > 0 && p.evidence.length >= 2;
        if (!ok) dropped++;
        else p.evidence.forEach((id) => claimed.add(id));
        return ok;
      })
      .slice(0, 3)
      .map(({ name, point, evidence }) => ({ name, point, evidence }));

  const working = cleanPoints(parsed.working);
  const notWorking = cleanPoints(parsed.not_working);
  return { brandCategory: parsed.brand_category, working, notWorking, dropped };
}
