import type { Analysis } from "./analyze";
import type { BrandKit } from "./brandkit";
import { patternName } from "./llm";
import { eligibleTitleFeatures, outlierIds } from "./stats";
import type { FeedContext } from "@/components/feed/types";

/** Everything the feed shows next to the LLM's words: DB rows and numbers computed in code. */
export function buildFeedContext(a: Analysis, kit: BrandKit | null, shareToken: string | null = null): FeedContext {
  const s = a.stats;
  const outliers = outlierIds(s?.videos ?? []);
  return {
    brandId: a.id,
    brandName: a.brandName,
    shareToken,
    kit: {
      logoUrl: kit?.logoUrl ?? null,
      logoLight: !!kit?.notes.logoLight,
      colors: kit?.colors ?? [],
      products: (kit?.products ?? []).filter((p) => !p.removed).map((p) => ({ name: p.name, price: p.price, currency: p.currency, imageUrl: p.imageUrl, url: p.url })),
    },
    videos: Object.fromEntries((s?.videos ?? []).map((v) => [v.id, { id: v.id, title: v.title, thumbnail: v.thumbnail, views: v.views, lift: v.lift, isShort: v.isShort, outlier: outliers.has(v.id) }])),
    patterns: Object.fromEntries([
      ...(a.llm?.working ?? []).map((p, i) => [`P${i + 1}`, { id: `P${i + 1}`, kind: "working" as const, name: patternName(p), point: p.point }]),
      ...(a.llm?.notWorking ?? []).map((p, i) => [`N${i + 1}`, { id: `N${i + 1}`, kind: "not working" as const, name: patternName(p), point: p.point }]),
    ]),
    eligibleFeatures: s ? eligibleTitleFeatures(s) : [],
  };
}
