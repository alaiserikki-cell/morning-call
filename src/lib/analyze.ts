import { getCachedAnalysis, setCachedAnalysis } from "./cache";
import { channelById, newTracker, recentVideos, parseYouTubeRef, resolveRef, type ChannelInfo } from "./youtube";
import { crawlWebsite, websiteFromShortLinks, websiteFromText, websiteFromVideos, type BrandInfo } from "./website";
import { activeProducts, ensureKit } from "./brandkit";
import { computeStats, type ChannelStats } from "./stats";
import { runAnalysis, type LlmResult } from "./llm";
import { LlmBusyError } from "./llm-provider";

export type Analysis = {
  id: string;
  createdAt: string;
  mode: "youtube" | "website-only";
  brandName: string;
  channel: ChannelInfo | null;
  website: BrandInfo | null;
  stats: ChannelStats | null;
  llm: LlmResult | null;
  llmError: string | null;
  llmBusy: boolean;
  quotaUnits: number;
};

export function websiteId(url: string) {
  return `web-${Buffer.from(new URL(url).origin).toString("base64url")}`;
}

export function websiteFromId(id: string) {
  return Buffer.from(id.slice(4), "base64url").toString();
}

/** Runs (or loads from the 24h cache) the full analysis for a channel ID or a website-only ID. */
export async function getAnalysis(id: string, siteHint?: string | null, opts: { fresh?: boolean } = {}): Promise<Analysis> {
  if (!opts.fresh) {
    const cached = await getCachedAnalysis<Analysis>(id);
    if (cached) return cached;
  }
  const q = newTracker();
  let channel: ChannelInfo | null = null;
  let site: string | null = siteHint ?? null;

  if (id.startsWith("web-")) {
    site = websiteFromId(id);
  } else {
    channel = await channelById(q, id);
    if (!channel) throw new Error("Channel not found");
    site ??= websiteFromText(channel.description);
  }

  // YouTube pull and website crawl run side by side when we already know the site. Otherwise the
  // site comes from the brand's own links in recent video descriptions (the API has no About links).
  const videosP = channel ? recentVideos(q, channel.uploadsPlaylist) : Promise.resolve([]);
  if (!site && channel) {
    const links = (await videosP).flatMap((v) => v.links);
    site = websiteFromVideos([...(await videosP).map((v) => v.links.join(" "))]) ?? (await websiteFromShortLinks(links));
  }
  const [videos, website] = await Promise.all([videosP, site ? crawlWebsite(site).catch(() => null) : Promise.resolve(null)]);

  // Website-only mode: the site may still link to a channel.
  if (!channel && website?.youtubeLinks.length) {
    const ref = parseYouTubeRef(website.youtubeLinks[0]);
    const found = ref ? await resolveRef(q, ref).catch(() => null) : null;
    if (found) return getAnalysis(found.id, site, opts);
  }

  const stats = channel && videos.length ? computeStats(videos) : null;

  // Brand kit is stored separately so user edits (removed products, colors) survive re-runs.
  // The LLM only ever sees the kit's active products.
  const kit = await ensureKit(id, website, channel?.thumbnail ?? null).catch((e) => {
    console.error("brand kit failed", e);
    return null;
  });
  const products = kit ? activeProducts(kit) : (website?.products ?? []);
  const brandName = channel?.title ?? website?.name ?? (site ? new URL(site).hostname : "Unknown brand");

  let llm: LlmResult | null = null;
  let llmError: string | null = null;
  let llmBusy = false;
  try {
    llm = await runAnalysis(brandName, website ? { ...website, products } : null, stats, products);
  } catch (e) {
    llmError = e instanceof Error ? e.message : String(e);
    llmBusy = e instanceof LlmBusyError;
    console.error("LLM failed", e);
  }

  const result: Analysis = {
    id,
    createdAt: new Date().toISOString(),
    mode: channel ? "youtube" : "website-only",
    brandName,
    channel,
    website,
    stats,
    llm,
    llmError,
    llmBusy,
    quotaUnits: q.used,
  };
  // Failed LLM runs aren't cached, so a retry gets a fresh attempt.
  if (llm) await setCachedAnalysis(id, result);
  return result;
}
