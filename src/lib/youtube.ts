import { logQuota, getCachedSearch, setCachedSearch } from "./cache";

const API = "https://www.googleapis.com/youtube/v3";

export type ChannelInfo = {
  id: string;
  title: string;
  handle: string | null;
  description: string;
  thumbnail: string;
  subscribers: number | null; // null when hidden
  totalViews: number;
  videoCount: number;
  uploadsPlaylist: string;
};

export type ChannelChoice = { id: string; title: string; handle: string | null; thumbnail: string; subscribers: number | null };

export type Video = {
  id: string;
  title: string;
  description: string; // first 600 chars, for the LLM
  links: string[]; // every URL in the full description, for finding the brand site
  publishedAt: string;
  thumbnail: string;
  durationSec: number;
  views: number;
  likes: number | null;
  comments: number | null;
};

class QuotaTracker {
  constructor(public requestId: string) {}
  used = 0;
  async call(endpoint: string, units: number, params: Record<string, string>) {
    const key = process.env.YOUTUBE_API_KEY;
    if (!key) throw new Error("YOUTUBE_API_KEY is not set");
    const url = `${API}/${endpoint}?${new URLSearchParams({ ...params, key })}`;
    this.used += units;
    void logQuota(this.requestId, endpoint, units);
    const res = await fetch(url, { cache: "no-store" });
    const json = await res.json();
    if (!res.ok) {
      const reason = json?.error?.errors?.[0]?.reason ?? "";
      if (/quota/i.test(reason) || /quota/i.test(json?.error?.message ?? ""))
        throw new Error("YouTube's free daily limit is used up. Try again tomorrow, or paste the brand's @handle or channel link (it uses far less).");
      throw new Error(`YouTube ${endpoint} failed: ${json?.error?.message ?? res.status}`);
    }
    return json;
  }
}

export function newTracker(requestId = crypto.randomUUID()) {
  return new QuotaTracker(requestId);
}

function toChannel(item: any): ChannelInfo {
  const s = item.snippet ?? {};
  const st = item.statistics ?? {};
  return {
    id: item.id,
    title: s.title,
    handle: s.customUrl ?? null,
    description: s.description ?? "",
    thumbnail: s.thumbnails?.high?.url ?? s.thumbnails?.default?.url ?? "",
    subscribers: st.hiddenSubscriberCount ? null : Number(st.subscriberCount ?? 0),
    totalViews: Number(st.viewCount ?? 0),
    videoCount: Number(st.videoCount ?? 0),
    uploadsPlaylist: item.contentDetails?.relatedPlaylists?.uploads ?? "",
  };
}

const CHANNEL_PARTS = "snippet,statistics,contentDetails";

export async function channelById(q: QuotaTracker, id: string) {
  const j = await q.call("channels", 1, { part: CHANNEL_PARTS, id });
  return j.items?.[0] ? toChannel(j.items[0]) : null;
}

export async function channelByHandle(q: QuotaTracker, handle: string) {
  const h = handle.startsWith("@") ? handle : `@${handle}`;
  const j = await q.call("channels", 1, { part: CHANNEL_PARTS, forHandle: h });
  return j.items?.[0] ? toChannel(j.items[0]) : null;
}

async function channelByUsername(q: QuotaTracker, username: string) {
  const j = await q.call("channels", 1, { part: CHANNEL_PARTS, forUsername: username });
  return j.items?.[0] ? toChannel(j.items[0]) : null;
}

async function channelOfVideo(q: QuotaTracker, videoId: string) {
  const j = await q.call("videos", 1, { part: "snippet", id: videoId });
  const cid = j.items?.[0]?.snippet?.channelId;
  return cid ? channelById(q, cid) : null;
}

/** Brand-name search. 100 units, so cached for 24h. Returns top 3. */
export async function searchChannels(q: QuotaTracker, name: string): Promise<ChannelChoice[]> {
  const key = name.trim().toLowerCase();
  const cached = await getCachedSearch<ChannelChoice[]>(key);
  if (cached) return cached;
  const j = await q.call("search", 100, { part: "snippet", type: "channel", q: name, maxResults: "5" });
  const ids: string[] = (j.items ?? []).map((i: any) => i.id?.channelId ?? i.snippet?.channelId).filter(Boolean);
  if (!ids.length) {
    await setCachedSearch(key, []);
    return [];
  }
  // One extra unit to get subscriber counts for the chips, in the same order search returned.
  const c = await q.call("channels", 1, { part: "snippet,statistics", id: ids.join(",") });
  const byId = new Map<string, any>((c.items ?? []).map((i: any) => [i.id, i]));
  const choices = ids
    .map((id) => byId.get(id))
    .filter(Boolean)
    .slice(0, 3)
    .map((i: any) => {
      const ch = toChannel(i);
      return { id: ch.id, title: ch.title, handle: ch.handle, thumbnail: ch.thumbnail, subscribers: ch.subscribers };
    });
  await setCachedSearch(key, choices);
  return choices;
}

/**
 * Finds a YouTube channel reference inside a URL or text, without spending search quota.
 * Returns null when the string has no YouTube reference.
 */
export function parseYouTubeRef(s: string):
  | { kind: "id"; value: string }
  | { kind: "handle"; value: string }
  | { kind: "user"; value: string }
  | { kind: "custom"; value: string }
  | { kind: "video"; value: string }
  | null {
  const t = s.trim();
  if (/^@[\w.\-]{2,}$/.test(t)) return { kind: "handle", value: t };
  if (/^UC[\w-]{22}$/.test(t)) return { kind: "id", value: t };
  const m =
    t.match(/youtube\.com\/(@[\w.\-%]+)/i) ??
    t.match(/youtube\.com\/channel\/(UC[\w-]{22})/i) ??
    t.match(/youtube\.com\/user\/([\w.\-]+)/i) ??
    t.match(/youtube\.com\/c\/([\w.\-%]+)/i) ??
    t.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([\w-]{11})/i);
  if (!m) return null;
  const v = decodeURIComponent(m[1]);
  if (m[0].includes("/channel/")) return { kind: "id", value: v };
  if (v.startsWith("@")) return { kind: "handle", value: v };
  if (m[0].includes("/user/")) return { kind: "user", value: v };
  if (m[0].includes("/c/")) return { kind: "custom", value: v };
  return { kind: "video", value: v };
}

export async function resolveRef(q: QuotaTracker, ref: NonNullable<ReturnType<typeof parseYouTubeRef>>) {
  switch (ref.kind) {
    case "id":
      return channelById(q, ref.value);
    case "handle":
      return channelByHandle(q, ref.value);
    case "user":
      return channelByUsername(q, ref.value);
    case "video":
      return channelOfVideo(q, ref.value);
    case "custom":
      // Legacy /c/ URLs usually match the handle; try that before spending search quota.
      return (await channelByHandle(q, ref.value)) ?? null;
  }
}

export function parseDuration(iso: string): number {
  const m = iso.match(/P(?:(\d+)D)?T?(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
  if (!m) return 0;
  return Number(m[1] ?? 0) * 86400 + Number(m[2] ?? 0) * 3600 + Number(m[3] ?? 0) * 60 + Number(m[4] ?? 0);
}

/** Last 50 uploads with stats: playlistItems.list (1) + videos.list (1). */
export async function recentVideos(q: QuotaTracker, uploadsPlaylist: string): Promise<Video[]> {
  if (!uploadsPlaylist) return [];
  // A channel with no uploads has no uploads playlist; YouTube answers 404 instead of an empty list.
  const pl = await q
    .call("playlistItems", 1, { part: "contentDetails", playlistId: uploadsPlaylist, maxResults: "50" })
    .catch((e: Error) => {
      if (/cannot be found/i.test(e.message)) return { items: [] };
      throw e;
    });
  const ids: string[] = (pl.items ?? []).map((i: any) => i.contentDetails?.videoId).filter(Boolean);
  if (!ids.length) return [];
  const v = await q.call("videos", 1, { part: "snippet,statistics,contentDetails", id: ids.join(","), maxResults: "50" });
  return (v.items ?? []).map((i: any) => ({
    id: i.id,
    title: i.snippet?.title ?? "",
    description: (i.snippet?.description ?? "").slice(0, 600),
    links: (i.snippet?.description ?? "").match(/https?:\/\/[^\s)"'<>]+/gi) ?? [],
    publishedAt: i.snippet?.publishedAt,
    thumbnail: i.snippet?.thumbnails?.medium?.url ?? i.snippet?.thumbnails?.default?.url ?? "",
    durationSec: parseDuration(i.contentDetails?.duration ?? ""),
    views: Number(i.statistics?.viewCount ?? 0),
    likes: i.statistics?.likeCount != null ? Number(i.statistics.likeCount) : null,
    comments: i.statistics?.commentCount != null ? Number(i.statistics.commentCount) : null,
  }));
}
