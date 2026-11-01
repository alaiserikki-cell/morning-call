// Every number shown on screen is computed here, never by the LLM.
import type { Video } from "./youtube";

export const MIN_SAMPLE = 5;
// YouTube Shorts can run up to 3 minutes (since Oct 2024), so 60s would misfile many Shorts as long-form.
const SHORT_MAX_SEC = 180;

export type VideoStat = Video & {
  isShort: boolean;
  likeRate: number | null; // likes / views
  commentRate: number | null; // comments / views
  lift: number | null; // views / median views of its group (Shorts or long-form)
};

export type FeatureCompare = {
  feature: string;
  withCount: number;
  withoutCount: number;
  withMedianLift: number | null;
  withoutMedianLift: number | null;
  lowSample: boolean;
};

export type ChannelStats = {
  videoCount: number;
  shorts: { count: number; medianViews: number | null; avgViews: number | null; lowSample: boolean };
  longForm: { count: number; medianViews: number | null; avgViews: number | null; lowSample: boolean };
  medianViews: number | null;
  medianLikeRate: number | null;
  medianCommentRate: number | null;
  cadence: { perWeek: number | null; medianGapDays: number | null; spanDays: number | null };
  bestDay: { day: string; medianLift: number; count: number; lowSample: boolean } | null;
  byDay: { day: string; count: number; medianLift: number | null }[];
  titleFeatures: FeatureCompare[];
  top: VideoStat[];
  bottom: VideoStat[];
  videos: VideoStat[];
  warnings: string[];
};

export function median(xs: number[]): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

const HINGLISH = new Set(
  "hai hain kya nahi nahin ka ki ke aur mein mai yaar bhai kaise karo karna wala wali hum tum apna apni accha acha bas sab abhi kyun kyu toh ji kuch bohot bahut bilkul desi ghar dil paisa sasta mast jugaad chalo dekho lagta".split(" ")
);
const OFFER_RE = /₹|\brs\.?\s?\d|\brupees?\b|\b\d+\s?%|\b(off|sale|offer|discount|deal|deals|free|price|cashback|coupon|buy\s?\d|combo|bogo)\b/i;

export const titleFeatureDefs: { name: string; test: (t: string) => boolean }[] = [
  { name: "Long title (60+ chars)", test: (t) => t.length >= 60 },
  { name: "Has a number", test: (t) => /\d/.test(t) },
  { name: "Asks a question", test: (t) => t.includes("?") },
  { name: "Hindi / Hinglish words", test: (t) => /[ऀ-ॿ]/.test(t) || (t.toLowerCase().match(/[a-z]+/g) ?? []).some((w) => HINGLISH.has(w)) },
  { name: "Price / offer word", test: (t) => OFFER_RE.test(t) },
];

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function istDay(iso: string) {
  // Day of week in India time (UTC+5:30), since uploads are judged by the brand's audience day.
  const d = new Date(new Date(iso).getTime() + 330 * 60 * 1000);
  return d.getUTCDay();
}

export function computeStats(raw: Video[]): ChannelStats {
  const warnings: string[] = [];
  const withViews = raw.filter((v) => v.views > 0);
  const shortsRaw = withViews.filter((v) => v.durationSec > 0 && v.durationSec <= SHORT_MAX_SEC);
  const longRaw = withViews.filter((v) => v.durationSec > SHORT_MAX_SEC);
  const shortMed = median(shortsRaw.map((v) => v.views));
  const longMed = median(longRaw.map((v) => v.views));

  const videos: VideoStat[] = raw.map((v) => {
    const isShort = v.durationSec > 0 && v.durationSec <= SHORT_MAX_SEC;
    const groupMed = isShort ? shortMed : longMed;
    return {
      ...v,
      isShort,
      likeRate: v.views > 0 && v.likes != null ? v.likes / v.views : null,
      commentRate: v.views > 0 && v.comments != null ? v.comments / v.views : null,
      lift: groupMed && v.views > 0 ? v.views / groupMed : null,
    };
  });

  const ranked = videos.filter((v) => v.lift != null).sort((a, b) => b.lift! - a.lift!);
  const top = ranked.slice(0, 5);
  const bottom = ranked.length > 5 ? ranked.slice(-5).reverse() : [];

  if (shortsRaw.length < MIN_SAMPLE) warnings.push(`Only ${shortsRaw.length} Shorts in the last ${raw.length} uploads, so Shorts comparisons are thin.`);
  if (longRaw.length < MIN_SAMPLE) warnings.push(`Only ${longRaw.length} long-form videos in the last ${raw.length} uploads, so long-form comparisons are thin.`);
  if (ranked.length < 10) warnings.push(`Only ${ranked.length} videos with views; top 5 and bottom 5 overlap or are missing.`);

  // Cadence over the span of the pulled uploads.
  const times = videos.map((v) => new Date(v.publishedAt).getTime()).filter(Number.isFinite).sort((a, b) => a - b);
  const gaps = times.slice(1).map((t, i) => (t - times[i]) / 86400000);
  const spanDays = times.length > 1 ? (times[times.length - 1] - times[0]) / 86400000 : null;
  const perWeek = spanDays && spanDays > 0 ? ((times.length - 1) / spanDays) * 7 : null;

  const byDayMap = new Map<number, number[]>();
  for (const v of videos) if (v.lift != null) byDayMap.set(istDay(v.publishedAt), [...(byDayMap.get(istDay(v.publishedAt)) ?? []), v.lift]);
  const byDay = DAYS.map((day, i) => ({ day, count: byDayMap.get(i)?.length ?? 0, medianLift: median(byDayMap.get(i) ?? []) }));
  const eligible = byDay.filter((d) => d.medianLift != null && d.count >= 2);
  const best = eligible.sort((a, b) => b.medianLift! - a.medianLift!)[0];
  const bestDay = best ? { day: best.day, medianLift: best.medianLift!, count: best.count, lowSample: best.count < MIN_SAMPLE } : null;
  if (bestDay?.lowSample) warnings.push(`Best upload day is based on ${bestDay.count} videos, so treat it as a hint.`);

  const titleFeatures: FeatureCompare[] = titleFeatureDefs.map(({ name, test }) => {
    const w = videos.filter((v) => v.lift != null && test(v.title)).map((v) => v.lift!);
    const wo = videos.filter((v) => v.lift != null && !test(v.title)).map((v) => v.lift!);
    return { feature: name, withCount: w.length, withoutCount: wo.length, withMedianLift: median(w), withoutMedianLift: median(wo), lowSample: w.length < MIN_SAMPLE || wo.length < MIN_SAMPLE };
  });

  return {
    videoCount: videos.length,
    shorts: { count: shortsRaw.length, medianViews: shortMed, avgViews: mean(shortsRaw.map((v) => v.views)), lowSample: shortsRaw.length < MIN_SAMPLE },
    longForm: { count: longRaw.length, medianViews: longMed, avgViews: mean(longRaw.map((v) => v.views)), lowSample: longRaw.length < MIN_SAMPLE },
    medianViews: median(withViews.map((v) => v.views)),
    medianLikeRate: median(videos.map((v) => v.likeRate).filter((x): x is number => x != null)),
    medianCommentRate: median(videos.map((v) => v.commentRate).filter((x): x is number => x != null)),
    cadence: { perWeek, medianGapDays: median(gaps), spanDays },
    bestDay,
    byDay,
    titleFeatures,
    top,
    bottom,
    videos,
    warnings,
  };
}

export const OUTLIER_LIFT = 20;
export const OUTLIER_SHARE = 0.4;

/** Videos likely driven by paid reach or a celebrity: lift over 20x, or over 40% of all views pulled. */
export function outlierIds(videos: VideoStat[]) {
  const total = videos.reduce((s, v) => s + v.views, 0);
  return new Set(videos.filter((v) => (v.lift ?? 0) > OUTLIER_LIFT || (total > 0 && v.views / total > OUTLIER_SHARE)).map((v) => v.id));
}

/** Title features a title fix may use: higher median lift with, and at least 5 videos on both sides. */
export function eligibleTitleFeatures(stats: ChannelStats) {
  return stats.titleFeatures.filter(
    (f) => f.withCount >= MIN_SAMPLE && f.withoutCount >= MIN_SAMPLE && f.withMedianLift != null && f.withoutMedianLift != null && f.withMedianLift > f.withoutMedianLift,
  );
}
