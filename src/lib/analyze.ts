import { getCachedAnalysis, setCachedAnalysis } from "./cache";
import { channelById, newTracker, recentVideos, parseYouTubeRef, resolveRef, type ChannelInfo } from "./youtube";
import { crawlWebsite, websiteFromText, type BrandInfo } from "./website";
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

  // YouTube pull and website crawl run side by side.
  const [videos, website] = await Promise.all([
    channel ? recentVideos(q, channel.uploadsPlaylist) : Promise.resolve([]),
    site ? crawlWebsite(site).catch(() => null) : Promise.resolve(null),
  ]);

  // Website-only mode: the site may still link to a channel.
  if (!channel && website?.youtubeLinks.length) {
    const ref = parseYouTubeRef(website.youtubeLinks[0]);
    const found = ref ? await resolveRef(q, ref).catch(() => null) : null;
    if (found) return getAnalysis(found.id, site, opts);
  }

  const stats = channel && videos.length ? computeStats(videos) : null;
  const brandName = channel?.title ?? website?.name ?? (site ? new URL(site).hostname : "Unknown brand");

  let llm: LlmResult | null = null;
  let llmError: string | null = null;
  let llmBusy = false;
  try {
    llm = await runAnalysis(brandName, website, stats);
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
