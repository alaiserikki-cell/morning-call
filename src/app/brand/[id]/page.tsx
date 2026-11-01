import Link from "next/link";
import { getAnalysis, type Analysis } from "@/lib/analyze";
import { fmtNum, fmtLift, fmtPct, fmtDuration } from "@/lib/format";
import { eligibleTitleFeatures, outlierIds, type VideoStat } from "@/lib/stats";
import { patternName, type AnalysisPoint } from "@/lib/llm";
import { getFeed, latestPlan } from "@/lib/cards";
import { computePrefs, learnedSentences, MIN_ACTIONS_TO_LEARN } from "@/lib/prefs";
import Feed from "@/components/feed/Feed";
import type { FeedContext } from "@/components/feed/types";
import BrandKitStrip from "@/components/BrandKitStrip";
import { loadKit } from "@/lib/brandkit";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

export default async function BrandPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ site?: string; fresh?: string }> }) {
  const { id } = await params;
  const { site, fresh } = await searchParams;
  let a: Analysis;
  try {
    a = await getAnalysis(decodeURIComponent(id), site ?? null, { fresh: fresh === "1" });
  } catch (e) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="text-2xl font-bold">Couldn&apos;t analyze this brand</h1>
        <p className="mt-2 text-muted">{e instanceof Error ? e.message : "Something went wrong."}</p>
        <Link href="/" className="btn-primary mt-6">Try another</Link>
      </main>
    );
  }

  const s = a.stats;
  const kit = await loadKit(a.id).catch(() => null);
  const byId = new Map((s?.videos ?? []).map((v) => [v.id, v]));
  const hasPatterns = !!a.llm && a.llm.working.length + a.llm.notWorking.length > 0;
  const initialCards = hasPatterns ? await getFeed(a.id).catch(() => null) : null;
  const outliers = outlierIds(s?.videos ?? []);
  // What the latest batch was built from, shown once there are enough actions to learn from.
  const [plan, prefs] = hasPatterns ? await Promise.all([latestPlan(a.id).catch(() => null), computePrefs(a.id).catch(() => null)]) : [null, null];
  const initialLearned = plan?.learned?.length && (prefs?.actions ?? 0) >= MIN_ACTIONS_TO_LEARN ? learnedSentences(plan.learned, "this") : [];
  // Everything the feed shows next to the LLM's words comes from here: DB rows and code.
  const feedCtx: FeedContext = {
    brandId: a.id,
    brandName: a.brandName,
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

  return (
    <main className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      {/* Channel header */}
      <section className="card flex flex-col gap-5 p-6 sm:flex-row sm:items-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {a.channel?.thumbnail && <img src={a.channel.thumbnail} alt="" className="h-20 w-20 rounded-full border border-line" />}
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{a.brandName}</h1>
            {a.llm?.brandCategory && a.llm.brandCategory !== "not available" && <span className="rounded-full bg-tint px-2.5 py-0.5 text-xs font-semibold text-accent-dark">{a.llm.brandCategory}</span>}
          </div>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
            {a.channel && (
              <a href={`https://www.youtube.com/channel/${a.channel.id}`} target="_blank" rel="noreferrer" className="hover:text-accent">
                {a.channel.handle ?? "YouTube channel"} ↗
              </a>
            )}
            {a.website && <a href={a.website.url} target="_blank" rel="noreferrer" className="hover:text-accent">{new URL(a.website.url).hostname} ↗</a>}
            <span>Analyzed {new Date(a.createdAt).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}</span>
          </div>
        </div>
        <Link href={`/brand/${id}?fresh=1${site ? `&site=${encodeURIComponent(site)}` : ""}`} className="btn-ghost self-start sm:self-center">Re-run</Link>
      </section>

      {a.mode === "website-only" && (
        <Notice tone="warn">
          No YouTube channel found for this brand, so this is <b>website-only mode</b>: there are no video stats to build cards from.
        </Notice>
      )}

      <BrandKitStrip kit={kit} brandId={a.id} brandName={a.brandName} />

      {a.llmBusy ? (
        <Notice tone="warn">Busy right now, try again in a minute. The YouTube numbers below are already loaded.</Notice>
      ) : (
        a.llmError && <Notice tone="warn">The written analysis failed ({a.llmError}). The numbers below are still accurate. Use Re-run to try again.</Notice>
      )}

      {/* The feed */}
      <section className="mt-8">
        {hasPatterns ? (
          <Feed initialCards={initialCards} initialLearned={initialLearned} ctx={feedCtx} />
        ) : (
          !a.llmError && <Notice tone="info">Cards are built from patterns in a brand&apos;s YouTube videos, and this brand has none to read yet.</Notice>
        )}
      </section>

      <details className="group mt-12">
        <summary className="card flex cursor-pointer list-none items-center justify-between p-5">
          <span>
            <span className="block text-xs font-semibold uppercase tracking-wider text-accent">How the cards were made</span>
            <span className="text-lg font-extrabold text-ink">The numbers behind your cards</span>
          </span>
          <span className="text-2xl text-muted transition group-open:rotate-90">›</span>
        </summary>

      {/* Stat cards */}
      {s && a.channel && (
        <section className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <Stat label="Subscribers" value={a.channel.subscribers != null ? fmtNum(a.channel.subscribers) : "Hidden"} sub={`${fmtNum(a.channel.totalViews)} total views`} />
          <Stat label="Median views" value={fmtNum(s.medianViews)} sub={`last ${s.videoCount} uploads · like rate ${fmtPct(s.medianLikeRate, 2)}`} />
          <Stat
            label="Shorts vs long-form"
            value={`${fmtNum(s.shorts.avgViews)} / ${fmtNum(s.longForm.avgViews)}`}
            sub={`avg views · ${s.shorts.count} Shorts, ${s.longForm.count} long`}
            warn={s.shorts.lowSample || s.longForm.lowSample}
          />
          <Stat
            label="Upload cadence"
            value={s.cadence.perWeek != null ? `${s.cadence.perWeek.toFixed(1)}/wk` : "—"}
            sub={s.bestDay ? `best day ${s.bestDay.day} (${fmtLift(s.bestDay.medianLift)} median lift, n=${s.bestDay.count})` : "best day: not enough data"}
            warn={s.bestDay?.lowSample}
          />
        </section>
      )}

      {s && s.warnings.length > 0 && (
        <Notice tone="info">
          <b>Small samples:</b> {s.warnings.join(" ")}
        </Notice>
      )}

      {/* Working / not working */}
      {s && a.llm && (
        <section className="mt-10 grid gap-6 lg:grid-cols-2">
          <PointColumn title="What's working" tone="good" points={a.llm.working} byId={byId} />
          <PointColumn title="What's not working" tone="bad" points={a.llm.notWorking} byId={byId} />
        </section>
      )}
      {a.llm && a.llm.dropped > 0 && <p className="mt-3 text-xs text-muted">{a.llm.dropped} point(s) were dropped because they cited videos that aren&apos;t in this channel&apos;s data.</p>}


      {/* Stats tables */}
      {s && (
        <section className="mt-14">
          <SectionHead kicker="The numbers" title="Top and bottom videos by lift" />
          <p className="-mt-3 mb-4 text-sm text-muted">Lift = views ÷ median views of the same format on this channel.</p>
          <div className="grid gap-6 lg:grid-cols-2">
            <VideoTable title="Top 5" videos={s.top} />
            <VideoTable title="Bottom 5" videos={s.bottom} />
          </div>

          <div className="card mt-6 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-line bg-tint-2 text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-5 py-3">Title pattern</th>
                  <th className="px-5 py-3">Median lift with</th>
                  <th className="px-5 py-3">Median lift without</th>
                  <th className="px-5 py-3">Videos (with / without)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {s.titleFeatures.map((f) => (
                  <tr key={f.feature}>
                    <td className="px-5 py-3 font-medium">{f.feature}</td>
                    <td className="px-5 py-3">{fmtLift(f.withMedianLift)}</td>
                    <td className="px-5 py-3">{fmtLift(f.withoutMedianLift)}</td>
                    <td className="px-5 py-3">
                      {f.withCount} / {f.withoutCount}
                      {f.lowSample && <span className="ml-2 rounded bg-[#fff4e0] px-1.5 py-0.5 text-xs font-semibold text-[#8a5a00]">under 5</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {a.website?.blocked && <Notice tone="info">{new URL(a.website.url).hostname} blocked automated reading, so cards use YouTube data only and say &quot;pick a product&quot;.</Notice>}
      {a.website && !a.website.blocked && (
        <section className="mt-14">
          <SectionHead kicker="From the website" title="What the brand says about itself" />
          <div className="grid gap-4 md:grid-cols-3">
            <div className="card p-5">
              <h4 className="text-sm font-bold">Product categories</h4>
              <p className="mt-2 text-sm text-muted">{a.website.categories.length ? a.website.categories.map((c) => `${c.name} (${c.count})`).join(", ") : "not available"}</p>
              <h4 className="mt-4 text-sm font-bold">Price range</h4>
              <p className="mt-1 text-sm text-muted">
                {a.website.priceRange ? `${a.website.priceRange.currency === "INR" ? "₹" : ""}${a.website.priceRange.min} – ${a.website.priceRange.currency === "INR" ? "₹" : ""}${a.website.priceRange.max}` : "not available"}
              </p>
            </div>
            <div className="card p-5">
              <h4 className="text-sm font-bold">Hero claims</h4>
              <ul className="mt-2 space-y-1 text-sm text-muted">{a.website.heroClaims.length ? a.website.heroClaims.slice(0, 5).map((h) => <li key={h}>“{h}”</li>) : <li>not available</li>}</ul>
            </div>
            <div className="card p-5">
              <h4 className="text-sm font-bold">Tone-of-voice words</h4>
              <div className="mt-2 flex flex-wrap gap-1.5">{a.website.toneWords.length ? a.website.toneWords.map((w) => <span key={w} className="rounded-full bg-tint px-2 py-0.5 text-xs font-medium text-accent-dark">{w}</span>) : <span className="text-sm text-muted">not available</span>}</div>
              <p className="mt-4 text-xs text-muted">{a.website.pagesFetched} pages read{a.website.isShopify ? " · Shopify catalog" : ""}</p>
            </div>
          </div>
        </section>
      )}

      </details>

      <p className="mt-10 text-xs text-muted">YouTube quota used for this analysis: {a.quotaUnits} units.</p>
    </main>
  );
}

function SectionHead({ kicker, title }: { kicker: string; title: string }) {
  return (
    <div className="mb-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-accent">{kicker}</p>
      <h2 className="mt-1 text-2xl font-extrabold tracking-tight text-ink">{title}</h2>
    </div>
  );
}

function Stat({ label, value, sub, warn }: { label: string; value: string; sub: string; warn?: boolean }) {
  return (
    <div className="card p-5">
      <div className="flex items-center justify-between text-sm font-medium text-muted">
        {label}
        {warn && <span title="Fewer than 5 videos in a group" className="rounded bg-[#fff4e0] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#8a5a00]">small sample</span>}
      </div>
      <div className="mt-2 text-2xl font-extrabold tracking-tight text-ink">{value}</div>
      <div className="mt-1 text-xs text-muted">{sub}</div>
    </div>
  );
}

function Notice({ tone, children }: { tone: "warn" | "info"; children: React.ReactNode }) {
  return <div className={`mt-6 rounded-xl px-4 py-3 text-sm ${tone === "warn" ? "bg-[#fff4e0] text-[#6b4700]" : "bg-tint-2 text-muted"}`}>{children}</div>;
}

function PointColumn({ title, tone, points, byId }: { title: string; tone: "good" | "bad"; points: AnalysisPoint[]; byId: Map<string, VideoStat> }) {
  return (
    <div className="card p-6">
      <h3 className="flex items-center gap-2 text-lg font-extrabold text-ink">
        <span className={`flex h-7 w-7 items-center justify-center rounded-full text-sm ${tone === "good" ? "bg-good-tint text-good" : "bg-bad-tint text-bad"}`}>{tone === "good" ? "↑" : "↓"}</span>
        {title}
      </h3>
      {points.length === 0 && <p className="mt-4 text-sm text-muted">No point survived the evidence check.</p>}
      <ol className="mt-4 space-y-5">
        {points.map((p, i) => (
          <li key={i}>
            <p className="text-sm leading-relaxed text-ink">
              <span className="mr-1 font-bold">{i + 1}.</span>
              {p.point}
            </p>
            <div className="mt-2.5 flex gap-2 overflow-x-auto pb-1">
              {p.evidence.map((vid) => {
                const v = byId.get(vid)!;
                return (
                  <a key={vid} href={`https://www.youtube.com/watch?v=${vid}`} target="_blank" rel="noreferrer" className="group w-36 shrink-0" title={v.title}>
                    <div className="relative overflow-hidden rounded-lg">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={v.thumbnail} alt="" className="aspect-video w-full object-cover transition group-hover:scale-105" />
                      <span className="absolute bottom-1 right-1 rounded bg-black/75 px-1 text-[10px] font-semibold text-white">{v.isShort ? "Short" : fmtDuration(v.durationSec)}</span>
                    </div>
                    <p className="mt-1 line-clamp-1 text-xs font-medium text-ink">{v.title}</p>
                    <p className="text-[11px] text-muted">{fmtNum(v.views)} views · {fmtLift(v.lift)} lift</p>
                  </a>
                );
              })}
            </div>
          </li>
        ))}
      </ol>
    </div>
  );
}

function VideoTable({ title, videos }: { title: string; videos: VideoStat[] }) {
  return (
    <div className="card overflow-hidden">
      <div className="border-b border-line px-5 py-3 text-sm font-bold">{title}</div>
      {videos.length === 0 && <p className="px-5 py-4 text-sm text-muted">Not enough videos.</p>}
      <ul className="divide-y divide-line">
        {videos.map((v) => (
          <li key={v.id}>
            <a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 px-5 py-3 hover:bg-tint-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={v.thumbnail} alt="" className="aspect-video w-20 shrink-0 rounded object-cover" />
              <div className="min-w-0 flex-1">
                <p className="line-clamp-1 text-sm font-medium">{v.title}</p>
                <p className="text-xs text-muted">
                  {v.isShort ? "Short" : "Long-form"} · {fmtNum(v.views)} views · likes {fmtPct(v.likeRate, 2)} · comments {fmtPct(v.commentRate, 2)}
                </p>
              </div>
              <span className="shrink-0 text-sm font-bold text-ink">{fmtLift(v.lift)}</span>
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}
