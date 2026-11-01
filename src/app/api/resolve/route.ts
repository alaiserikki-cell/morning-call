import { NextResponse } from "next/server";
import { newTracker, parseYouTubeRef, resolveRef, searchChannels } from "@/lib/youtube";
import { normalizeUrl, crawlWebsite } from "@/lib/website";
import { websiteId } from "@/lib/analyze";

export const maxDuration = 30;

type Source = "auto" | "youtube" | "brand" | "website";

/**
 * Turns the search-box input into a destination:
 *  - { kind: "channel", id, site? }  → go to /brand/[id]
 *  - { kind: "choices", channels }   → user picks one of the top 3
 *  - { kind: "website-only", id }    → no channel found, analyze the site alone
 */
export async function POST(req: Request) {
  const { q, source = "auto" } = (await req.json()) as { q?: string; source?: Source };
  const input = (q ?? "").trim();
  if (!input) return NextResponse.json({ error: "Type a brand name, YouTube link or website." }, { status: 400 });

  const tracker = newTracker();
  try {
    // 1. YouTube link or handle: 1 unit, never search.
    const ytRef = source === "website" ? null : parseYouTubeRef(input);
    if (ytRef || (source === "youtube" && /^[\w.\-]{3,}$/.test(input))) {
      const ch = await resolveRef(tracker, ytRef ?? { kind: "handle", value: `@${input}` });
      if (ch) return NextResponse.json({ kind: "channel", id: ch.id, units: tracker.used });
      if (source === "youtube") return NextResponse.json({ error: "Couldn't find that YouTube channel." }, { status: 404 });
    }

    // 2. Website URL: look for a YouTube link on the page.
    const url = source === "brand" ? null : normalizeUrl(input);
    if (url && (source === "website" || /[./]/.test(input))) {
      const site = await crawlWebsiteForLinks(url);
      if (site.ref) {
        const ch = await resolveRef(tracker, site.ref).catch(() => null);
        if (ch) return NextResponse.json({ kind: "channel", id: ch.id, site: url, units: tracker.used });
      }
      return NextResponse.json({ kind: "website-only", id: websiteId(url), units: tracker.used });
    }

    // 3. Brand name: search.list (100 units, cached 24h), user confirms.
    const channels = await searchChannels(tracker, input);
    if (!channels.length) return NextResponse.json({ error: "No YouTube channel found for that name. Try its @handle or channel link, or the brand's website." }, { status: 404 });
    return NextResponse.json({ kind: "choices", channels, units: tracker.used });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Something went wrong" }, { status: 500 });
  }
}

// Homepage only: the full crawl happens once, during analysis.
async function crawlWebsiteForLinks(url: string) {
  const info = await crawlWebsite(url, { homepageOnly: true }).catch(() => null);
  const ref = info?.youtubeLinks.map(parseYouTubeRef).find(Boolean) ?? null;
  return { ref };
}
