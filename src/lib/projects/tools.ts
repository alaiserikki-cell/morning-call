// Marketing methods run on a client's own numbers. Pure functions, used in the browser so raw files never leave it.
// Written here from the methods in these repos (only the method; most have no licence, so no code is copied):
//   RFM scoring: github.com/iposoon/RFM-Analysis
//   K-means segments: github.com/QuantumCoderrr/Customer_Seg
//   Channel funnel, including "can't separate these channels": github.com/L-1214/Olist-marketing-funnel-analysis
//   Two-proportion z-test: github.com/carlosmhenao/AB-Testing-ROI-Analysis

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^﻿/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') {
        cell += '"';
        i++;
      } else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && src[i + 1] === "\n") i++;
      row.push(cell);
      if (row.some((x) => x.trim())) rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim())) rows.push(row);
  return rows;
}

/** Quotes a cell, and stops spreadsheets running a cell as a formula. */
export function csvCell(s: string) {
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
  return `"${safe.replace(/"/g, '""')}"`;
}

export const toNumber = (s: string) => {
  const n = Number(String(s ?? "").replace(/[₹$,\s]/g, ""));
  return Number.isFinite(n) ? n : null;
};

const median = (xs: number[]) => {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

const round = (n: number, d = 1) => Math.round(n * 10 ** d) / 10 ** d;

// Abramowitz and Stegun 26.2.17: standard normal CDF.
function normalCdf(z: number) {
  const t = 1 / (1 + 0.2316419 * Math.abs(z));
  const d = 0.3989423 * Math.exp((-z * z) / 2);
  const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
  return z > 0 ? 1 - p : p;
}

/** Two-sided two-proportion z-test. Returns null p when a group is empty. */
export function twoProportion(aN: number, aX: number, bN: number, bX: number) {
  if (aN <= 0 || bN <= 0) return { aRate: 0, bRate: 0, z: 0, p: null as number | null };
  const a = aX / aN;
  const b = bX / bN;
  const pool = (aX + bX) / (aN + bN);
  const se = Math.sqrt(pool * (1 - pool) * (1 / aN + 1 / bN));
  if (!se) return { aRate: a, bRate: b, z: 0, p: null as number | null };
  const z = (b - a) / se;
  return { aRate: a, bRate: b, z, p: 2 * (1 - normalCdf(Math.abs(z))) };
}

export function abTest(aN: number, aX: number, bN: number, bX: number) {
  if (![aN, aX, bN, bX].every((n) => Number.isFinite(n) && n >= 0) || aX > aN || bX > bN || !aN || !bN) return null;
  const t = twoProportion(aN, aX, bN, bX);
  const se = Math.sqrt((t.aRate * (1 - t.aRate)) / aN + (t.bRate * (1 - t.bRate)) / bN);
  const diff = t.bRate - t.aRate;
  const significant = t.p != null && t.p < 0.05;
  const lowCounts = Math.min(aX, bX, aN - aX, bN - bX) < 5;
  return {
    aRate: round(t.aRate * 100, 2),
    bRate: round(t.bRate * 100, 2),
    diffPoints: round(diff * 100, 2),
    relativeLift: t.aRate ? round((diff / t.aRate) * 100, 1) : null,
    ciLow: round((diff - 1.96 * se) * 100, 2),
    ciHigh: round((diff + 1.96 * se) * 100, 2),
    p: t.p == null ? null : round(t.p, 4),
    significant,
    lowCounts,
    verdict: lowCounts ? "Too few conversions to trust this test. Keep it running." : significant ? (diff > 0 ? "B beats A at 5% significance." : "A beats B at 5% significance.") : "No clear winner at 5% significance. Treat the difference as noise until more data comes in.",
  };
}

export type OrderRow = { customer: string; date: Date; amount: number };

export function readOrders(rows: string[][], cols: { customer: number; date: number; amount: number }) {
  const orders: OrderRow[] = [];
  let skipped = 0;
  for (const r of rows) {
    const customer = (r[cols.customer] ?? "").trim();
    const date = new Date((r[cols.date] ?? "").trim());
    const amount = toNumber(r[cols.amount] ?? "");
    if (!customer || Number.isNaN(date.getTime()) || amount == null) skipped++;
    else orders.push({ customer, date, amount });
  }
  return { orders, skipped };
}

type Cust = { recency: number; frequency: number; monetary: number };

function customersOf(orders: OrderRow[]) {
  const end = Math.max(...orders.map((o) => o.date.getTime()));
  const map = new Map<string, { last: number; n: number; total: number }>();
  for (const o of orders) {
    const c = map.get(o.customer) ?? { last: 0, n: 0, total: 0 };
    c.last = Math.max(c.last, o.date.getTime());
    c.n++;
    c.total += o.amount;
    map.set(o.customer, c);
  }
  return [...map.values()].map<Cust>((c) => ({ recency: Math.round((end - c.last) / 86400000), frequency: c.n, monetary: c.total }));
}

/** Score of 1 to 5 by rank. Ties share a score, so a metric most customers tie on isn't split at random. */
function scorer(values: number[], higherIsBetter: boolean) {
  const sorted = [...values].sort((a, b) => a - b);
  return (v: number) => {
    let lo = 0;
    while (lo < sorted.length && sorted[lo] < v) lo++;
    const s = Math.min(5, Math.floor((lo / sorted.length) * 5) + 1);
    return higherIsBetter ? s : 6 - s;
  };
}

// The usual RFM rule set: recency against frequency decides the label.
function rfmLabel(r: number, f: number) {
  if (r >= 4 && f >= 4) return "Champions";
  if (r >= 3 && f >= 3) return "Loyal";
  if (r >= 4 && f <= 2) return "New or one-time";
  if (r === 3) return "Needs attention";
  if (r <= 2 && f >= 3) return "At risk";
  return "Lapsed";
}

export type SegmentRow = { name: string; customers: number; share: number; revenueShare: number; medianRecencyDays: number; medianOrders: number; medianSpend: number };

function summarise(name: string, group: Cust[], total: number, revenue: number): SegmentRow {
  const rev = group.reduce((s, c) => s + c.monetary, 0);
  return {
    name,
    customers: group.length,
    share: round((100 * group.length) / total),
    revenueShare: revenue ? round((100 * rev) / revenue) : 0,
    medianRecencyDays: median(group.map((c) => c.recency)),
    medianOrders: median(group.map((c) => c.frequency)),
    medianSpend: round(median(group.map((c) => c.monetary)), 0),
  };
}

export function rfmSegments(orders: OrderRow[]) {
  const custs = customersOf(orders);
  const rev = custs.reduce((s, c) => s + c.monetary, 0);
  const rs = scorer(custs.map((c) => c.recency), false);
  const fs = scorer(custs.map((c) => c.frequency), true);
  const groups = new Map<string, Cust[]>();
  for (const c of custs) {
    const l = rfmLabel(rs(c.recency), fs(c.frequency));
    groups.set(l, [...(groups.get(l) ?? []), c]);
  }
  return {
    customers: custs.length,
    orders: orders.length,
    repeatRate: round((100 * custs.filter((c) => c.frequency > 1).length) / custs.length),
    segments: [...groups].map(([n, g]) => summarise(n, g, custs.length, rev)).sort((a, b) => b.revenueShare - a.revenueShare),
  };
}

/** K-means on standardised log values. Starts from farthest points, so the same file gives the same result. */
export function kmeansSegments(orders: OrderRow[], k = 4) {
  const custs = customersOf(orders);
  if (custs.length < k * 10) return null;
  const raw = custs.map((c) => [Math.log1p(c.recency), Math.log1p(c.frequency), Math.log1p(Math.max(c.monetary, 0))]);
  const stat = [0, 1, 2].map((d) => {
    const m = raw.reduce((s, p) => s + p.at(d)!, 0) / raw.length;
    return { m, s: Math.sqrt(raw.reduce((s, p) => s + (p.at(d)! - m) ** 2, 0) / raw.length) || 1 };
  });
  const pts = raw.map((p) => p.map((v, d) => (v - stat.at(d)!.m) / stat.at(d)!.s));
  const dist = (a: number[], b: number[]) => a.reduce((s, v, i) => s + (v - b.at(i)!) ** 2, 0);
  const centers: number[][] = [pts[0]];
  while (centers.length < k) {
    let best = pts[0];
    let far = -1;
    for (const p of pts) {
      const d = Math.min(...centers.map((c) => dist(p, c)));
      if (d > far) {
        far = d;
        best = p;
      }
    }
    centers.push(best);
  }
  let assign = pts.map(() => 0);
  for (let it = 0; it < 50; it++) {
    const next = pts.map((p) => centers.reduce((bi, c, i) => (dist(p, c) < dist(p, centers.at(bi)!) ? i : bi), 0));
    const same = next.every((v, i) => v === assign.at(i));
    assign = next;
    for (let c = 0; c < k; c++) {
      const members = pts.filter((_, i) => assign.at(i) === c);
      if (members.length) centers.splice(c, 1, [0, 1, 2].map((d) => members.reduce((s, p) => s + p.at(d)!, 0) / members.length));
    }
    if (same && it > 0) break;
  }
  const rev = custs.reduce((s, c) => s + c.monetary, 0);
  return Array.from({ length: k }, (_, c) => custs.filter((_, i) => assign.at(i) === c))
    .filter((g) => g.length)
    .map((g, i) => summarise(`Cluster ${i + 1}`, g, custs.length, rev))
    .sort((a, b) => b.revenueShare - a.revenueShare);
}

export type FunnelRow = { channel: string; leads: number; wins: number; rate: number; leadShare: number; winShare: number; low: number; high: number; vsBest: "best" | "can't separate from best" | "lower than best"; medianDays: number | null };

function wilson(x: number, n: number) {
  if (!n) return { low: 0, high: 0 };
  const z = 1.96;
  const p = x / n;
  const den = 1 + (z * z) / n;
  const mid = p + (z * z) / (2 * n);
  const off = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return { low: round((100 * (mid - off)) / den), high: round((100 * (mid + off)) / den) };
}

/** Accepts one row per channel (leads, wins), or one row per lead (channel, won yes/no). */
export function channelFunnel(rows: string[][], cols: { channel: number; leads: number | null; wins: number; days: number | null }) {
  const map = new Map<string, { leads: number; wins: number; days: number[] }>();
  let skipped = 0;
  for (const r of rows) {
    const ch = (r[cols.channel] ?? "").trim() || "(no channel recorded)";
    const g = map.get(ch) ?? { leads: 0, wins: 0, days: [] };
    if (cols.leads != null) {
      const l = toNumber(r[cols.leads] ?? "");
      const w = toNumber(r[cols.wins] ?? "");
      if (l == null || w == null || w > l || l < 0 || w < 0) {
        skipped++;
        continue;
      }
      g.leads += l;
      g.wins += w;
    } else {
      const v = (r[cols.wins] ?? "").trim().toLowerCase();
      g.leads++;
      if (["1", "yes", "y", "true", "won", "converted", "purchased"].includes(v)) g.wins++;
    }
    if (cols.days != null) {
      const d = toNumber(r[cols.days] ?? "");
      if (d != null && (r[cols.days] ?? "").trim() !== "") g.days.push(d);
    }
    map.set(ch, g);
  }
  const totalLeads = [...map.values()].reduce((s, g) => s + g.leads, 0);
  const totalWins = [...map.values()].reduce((s, g) => s + g.wins, 0);
  const named = [...map].filter(([, g]) => g.leads > 0);
  const best = named.filter(([, g]) => g.leads >= 30).sort((a, b) => b[1].wins / b[1].leads - a[1].wins / a[1].leads)[0] ?? named.sort((a, b) => b[1].wins / b[1].leads - a[1].wins / a[1].leads)[0];
  const channels: FunnelRow[] = named
    .map(([channel, g]) => {
      const p = best ? twoProportion(best[1].leads, best[1].wins, g.leads, g.wins).p : null;
      return {
        channel,
        leads: g.leads,
        wins: g.wins,
        rate: round((100 * g.wins) / g.leads),
        leadShare: totalLeads ? round((100 * g.leads) / totalLeads) : 0,
        winShare: totalWins ? round((100 * g.wins) / totalWins) : 0,
        ...wilson(g.wins, g.leads),
        vsBest: (channel === best?.[0] ? "best" : p != null && p < 0.05 ? "lower than best" : "can't separate from best") as FunnelRow["vsBest"],
        medianDays: g.days.length ? median(g.days) : null,
      };
    })
    .sort((a, b) => b.rate - a.rate);
  return { totalLeads, totalWins, overallRate: totalLeads ? round((100 * totalWins) / totalLeads) : 0, channels, skipped };
}

/** Picks a column by likely header words; the person can change it. */
export function guessColumn(headers: string[], words: string[]) {
  const norm = headers.map((h) => h.toLowerCase().replace(/[^a-z]/g, ""));
  for (const w of words) {
    const i = norm.findIndex((h) => h === w);
    if (i >= 0) return i;
  }
  for (const w of words) {
    const i = norm.findIndex((h) => h.includes(w));
    if (i >= 0) return i;
  }
  return -1;
}
