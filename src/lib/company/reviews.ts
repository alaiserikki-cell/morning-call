// Every number in a company report is computed here from the raw reviews, never by the LLM.
// Coding is by keyword, so it misses some cases and misfiles others; the page says so.

export type Review = { stars: number; date: string; text: string; replied: boolean | null; store: "play" | "ios" };
export type Example = { stars: number; date: string; text: string; store: "play" | "ios" };

export const THEMES = [
  { key: "support", label: "Support unreachable", re: /support|customer (care|service)|no response|not respond|whatsapp|chatbot|bot\b|no number|ignored?|reply|ticket|email/i },
  { key: "quality", label: "Item not as described, or failed checks", re: /not as|doesn'?t match|not match|misleading|mismatch|fake listing|listings are fake|verification|quality|\bqc\b|defect|damag|broken|not working|bed ?bugs|faulty|issue|purchase year|manufactur/i },
  { key: "refund", label: "Return or refund", re: /return|refund/i },
  { key: "delivery", label: "Delivery date keeps moving", re: /delay|extend|not (been )?deliver|hasn'?t (reached|arrived)|still (not|waiting)|expected delivery|delivery date|late|rescheduled|arriving/i },
  { key: "fees", label: "Fees or pricing", re: /fee|charge|expensive|over ?priced|same rate|price is new|costly|high price|30 ?%|percent/i },
  { key: "scam", label: "\"Scam\" or \"fraud\" words", re: /scam|fraud|cheat|loot|sketchy|fake/i },
  { key: "stability", label: "App stability", re: /crash|slow to open|not working properly|closing|update|upload/i },
  { key: "cancel", label: "Cancellation or seller backs out", re: /cancel|seller (not|already)|sold (it )?to someone|offer rejected|not responding|no deal/i },
  { key: "payout", label: "Payout slow", re: /payout|payment (has not|delay|not)|delay in payment|get your (money|payment)|withheld/i },
  { key: "pickup", label: "Pickup failures", re: /pickup|pick up|picked|associate|delivery partner/i },
] as const;

export const MOTIVATIONS = [
  { key: "value", label: "Value", re: /deal|price|afford|cheap|discount|save|half|worth|budget/i },
  { key: "convenience", label: "Convenience", re: /doorstep|hassle|easy|smooth|pickup|convenient|deliver|seamless|handled/i },
  { key: "trust", label: "Trust", re: /safe|trust|verif|secure|scam|genuine|guarantee|reliable|peace of mind/i },
  { key: "discovery", label: "Discovery", re: /variety|range|find|discover|browse|curat|collect|rare|option/i },
  { key: "circular", label: "Circular consumption", re: /sustain|another life|reuse|environment|waste|second life|planet|recycl|circular/i },
] as const;

const CITIES = ["bangalore", "bengaluru", "mumbai", "delhi", "hyderabad", "pune", "chennai", "kolkata", "gurgaon", "gurugram", "noida", "ahmedabad", "jaipur", "lucknow", "indore", "surat"];
const STOP = new Set("the a an and or to of in on for with is it this that was are i my me we you your they their them be been have has had at as by from but not so very app really just also all can get got good great nice best".split(" "));
const REGIONAL_SCRIPT = /[ऀ-෿]/;

const pct = (n: number, d: number) => (d ? Math.round((100 * n) / d) : 0);
const day = (iso: string) => iso.slice(0, 10);
const words = (t: string) => t.toLowerCase().replace(/[^a-z\s-]/g, " ").split(/\s+/).filter((w) => w && !STOP.has(w));

function phrasesOf(t: string) {
  const w = words(t);
  const out = new Set<string>();
  for (let i = 0; i < w.length - 1; i++) out.add(`${w[i]} ${w[i + 1]}`);
  return out;
}

/**
 * Finds positive reviews that repeat phrases common among positive reviews but almost absent from
 * negative ones, posted in bursts. It flags a pattern to ask about; it does not prove anything.
 */
export function findRepeatedPhrasing(rows: Review[]) {
  const pos = rows.filter((r) => r.stars >= 4);
  const neg = rows.filter((r) => r.stars <= 2);
  const inPos = new Map<string, number>();
  const inNeg = new Map<string, number>();
  for (const r of pos) for (const p of phrasesOf(r.text)) inPos.set(p, (inPos.get(p) ?? 0) + 1);
  for (const r of neg) for (const p of phrasesOf(r.text)) inNeg.set(p, (inNeg.get(p) ?? 0) + 1);
  const minDocs = Math.max(5, Math.ceil(pos.length * 0.05));
  const phrases = [...inPos].filter(([p, c]) => c >= minDocs && (inNeg.get(p) ?? 0) <= 1).sort((a, b) => b[1] - a[1]).map(([p]) => p);
  const set = new Set(phrases);
  const candidates = pos.filter((r) => [...phrasesOf(r.text)].filter((p) => set.has(p)).length >= 3);
  const perDay = new Map<string, number>();
  for (const r of candidates) perDay.set(day(r.date), (perDay.get(day(r.date)) ?? 0) + 1);
  const flagged = candidates.filter((r) => (perDay.get(day(r.date)) ?? 0) >= 3);
  const days = [...new Set(flagged.map((r) => day(r.date)))].sort();
  const busiest = [...perDay].filter(([d]) => days.includes(d)).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([d, n]) => ({ day: d, count: n }));
  return { flagged: new Set(flagged), phrases: phrases.slice(0, 6), days, busiest };
}

function example(r: Review): Example {
  const t = r.text.replace(/\s+/g, " ").trim();
  return { stars: r.stars, date: day(r.date), store: r.store, text: t.length > 150 ? `${t.slice(0, 150).trimEnd()}…` : t };
}

export function themeShares(lowRows: Review[]) {
  return THEMES.map((t) => {
    const hits = lowRows.filter((r) => t.re.test(r.text));
    return { key: t.key as string, label: t.label as string, count: hits.length, share: pct(hits.length, lowRows.length), examples: hits.slice(0, 2).map(example) };
  });
}

/** Compares how often a name is mentioned, across reviews with repeated phrasing removed. */
export function mentionCounts(rows: Review[], names: string[]) {
  return names.map((n) => ({ name: n, count: rows.filter((r) => r.text.toLowerCase().includes(n.toLowerCase())).length }));
}

export function analyzeReviews(rows: Review[]) {
  const sorted = [...rows].sort((a, b) => a.date.localeCompare(b.date));
  const rep = findRepeatedPhrasing(sorted);
  const clean = sorted.filter((r) => !rep.flagged.has(r));
  const avg = (a: Review[]) => (a.length ? Math.round((100 * a.reduce((s, r) => s + r.stars, 0)) / a.length) / 100 : null);

  const byPeriod = new Map<string, { label: string; n: number; low: number }>();
  for (const r of clean) {
    const d = new Date(r.date);
    if (Number.isNaN(d.getTime())) continue;
    const early = d.getUTCDate() <= 15;
    const key = `${d.toISOString().slice(0, 7)}${early ? "a" : "b"}`;
    const label = `${early ? "Early" : "Late"} ${d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}`;
    const p = byPeriod.get(key) ?? { label, n: 0, low: 0 };
    p.n++;
    if (r.stars <= 2) p.low++;
    byPeriod.set(key, p);
  }
  const periods = [...byPeriod.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([, p]) => ({ ...p, share: pct(p.low, p.n) }))
    .slice(-10);

  const low = clean.filter((r) => r.stars <= 2);
  const positive = clean.filter((r) => r.stars >= 4 && r.text.length >= 25);
  const play = clean.filter((r) => r.store === "play");
  const playLow = play.filter((r) => r.stars <= 2);
  const cities = CITIES.map((c) => ({ city: c, count: clean.filter((r) => new RegExp(`\\b${c}\\b`, "i").test(r.text)).length }))
    .filter((c) => c.count > 0)
    .sort((a, b) => b.count - a.count);

  return {
    total: sorted.length,
    playCount: sorted.filter((r) => r.store === "play").length,
    iosCount: sorted.filter((r) => r.store === "ios").length,
    from: sorted[0] ? day(sorted[0].date) : null,
    to: sorted.at(-1) ? day(sorted.at(-1)!.date) : null,
    avgAll: avg(sorted),
    avgClean: avg(clean),
    cleanCount: clean.length,
    stars: [1, 2, 3, 4, 5].map((s) => ({ stars: s, count: sorted.filter((r) => r.stars === s).length })),
    repeated: { count: rep.flagged.size, positive: sorted.filter((r) => r.stars >= 4).length, phrases: rep.phrases, days: rep.days, busiest: rep.busiest },
    periods,
    lowCount: low.length,
    themes: themeShares(low).sort((a, b) => b.count - a.count),
    positiveCount: positive.length,
    motivations: MOTIVATIONS.map((m) => {
      const c = positive.filter((r) => m.re.test(r.text)).length;
      return { key: m.key as string, label: m.label as string, count: c, share: pct(c, positive.length) };
    }).sort((a, b) => b.count - a.count),
    regionalScript: sorted.filter((r) => REGIONAL_SCRIPT.test(r.text)).length,
    cities,
    replies: { all: pct(play.filter((r) => r.replied).length, play.length), low: pct(playLow.filter((r) => r.replied).length, playLow.length), playCount: play.length, lowCount: playLow.length },
  };
}

export type ReviewFindings = ReturnType<typeof analyzeReviews>;

/** Reviews left after removing repeated-phrasing ones, for counting mentions. */
export function cleanReviews(rows: Review[]) {
  const rep = findRepeatedPhrasing(rows);
  return rows.filter((r) => !rep.flagged.has(r));
}

/** Sample size per arm for a two-proportion test (5% significance, 80% power). Used as a planning example. */
export function samplePerArm(p1: number, p2: number) {
  const za = 1.96;
  const zb = 0.8416;
  const pbar = (p1 + p2) / 2;
  const num = za * Math.sqrt(2 * pbar * (1 - pbar)) + zb * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2));
  return Math.ceil((num * num) / ((p1 - p2) * (p1 - p2)));
}
