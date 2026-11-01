// Client-side shapes for the feed. Every number here comes from the DB or code, never the LLM.

export type FeedProduct = { name: string; price: number | null; currency: string; imageUrl: string | null; url: string | null };
export type FeedKit = { logoUrl: string | null; logoLight: boolean; colors: string[]; products: FeedProduct[] };
export type FeedVideo = { id: string; title: string; thumbnail: string; views: number; lift: number | null; isShort: boolean; outlier: boolean };
export type FeedPattern = { id: string; kind: "working" | "not working"; name: string; point: string };
export type FeedFeature = { feature: string; withMedianLift: number | null; withoutMedianLift: number | null; withCount: number; withoutCount: number };

export type FeedContext = {
  brandId: string;
  brandName: string;
  kit: FeedKit;
  videos: Record<string, FeedVideo>;
  patterns: Record<string, FeedPattern>;
  eligibleFeatures: FeedFeature[];
  shareToken?: string | null;
};
