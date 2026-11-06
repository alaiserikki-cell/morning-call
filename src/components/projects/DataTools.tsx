"use client";

import { useMemo, useState } from "react";
import type { Datasets } from "@/lib/projects/store";
import { abTest, channelFunnel, guessColumn, kmeansSegments, parseCsv, readOrders, rfmSegments, type FunnelRow, type SegmentRow } from "@/lib/projects/tools";

type Loaded = { name: string; headers: string[]; rows: string[][] };

async function loadCsv(file: File): Promise<Loaded> {
  const all = parseCsv(await file.text());
  return { name: file.name, headers: all[0] ?? [], rows: all.slice(1) };
}

function Pick({ label, value, headers, onChange, optional }: { label: string; value: number; headers: string[]; onChange: (n: number) => void; optional?: boolean }) {
  return (
    <label className="block text-xs font-semibold text-muted">
      {label}
      <select value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm font-normal text-ink">
        <option value={-1}>{optional ? "None" : "Choose…"}</option>
        {headers.map((h, i) => <option key={i} value={i}>{h}</option>)}
      </select>
    </label>
  );
}

function Segments({ rows }: { rows: SegmentRow[] }) {
  return (
    <div className="mt-2 overflow-x-auto">
      <table className="w-full text-left text-xs">
        <thead className="text-muted"><tr>{["Segment", "Customers", "% customers", "% revenue", "Days since last order", "Orders", "Spend"].map((h) => <th key={h} className="py-1 pr-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody className="divide-y divide-line">
          {rows.map((s) => <tr key={s.name}>{[s.name, s.customers, `${s.share}%`, `${s.revenueShare}%`, s.medianRecencyDays, s.medianOrders, s.medianSpend].map((c, i) => <td key={i} className="py-1 pr-3">{c}</td>)}</tr>)}
        </tbody>
      </table>
      <p className="mt-1 text-[11px] text-muted">Days, orders and spend are medians.</p>
    </div>
  );
}

export default function DataTools({ projectId, datasets, onChange }: { projectId: string; datasets: Datasets; onChange: (d: Datasets) => void }) {
  const [msg, setMsg] = useState<string | null>(null);

  const [orders, setOrders] = useState<Loaded | null>(null);
  const [oc, setOc] = useState({ customer: -1, date: -1, amount: -1 });
  const [fn, setFn] = useState<Loaded | null>(null);
  const [fc, setFc] = useState({ channel: -1, leads: -1, wins: -1, days: -1 });
  const [ab, setAb] = useState({ name: "", aN: "", aX: "", bN: "", bX: "" });

  const rfm = useMemo(() => {
    if (!orders || oc.customer < 0 || oc.date < 0 || oc.amount < 0) return null;
    const { orders: rows, skipped } = readOrders(orders.rows, oc);
    if (!rows.length) return { error: "No usable rows. Check the columns: dates must be readable and amounts numeric." };
    return { skipped, fileRows: orders.rows.length, ...rfmSegments(rows), clusters: kmeansSegments(rows) };
  }, [orders, oc]);

  const funnel = useMemo(() => {
    if (!fn || fc.channel < 0 || fc.wins < 0) return null;
    return channelFunnel(fn.rows, { channel: fc.channel, leads: fc.leads >= 0 ? fc.leads : null, wins: fc.wins, days: fc.days >= 0 ? fc.days : null });
  }, [fn, fc]);

  const abResult = useMemo(() => {
    if (![ab.aN, ab.aX, ab.bN, ab.bX].every((v) => v !== "")) return null;
    return abTest(Number(ab.aN), Number(ab.aX), Number(ab.bN), Number(ab.bX));
  }, [ab]);

  async function save(body: object, done: string) {
    const res = await fetch(`/api/projects/${projectId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = await res.json();
    if (res.ok) {
      onChange(j.datasets);
      setMsg(done);
    } else setMsg(j.error ?? "That didn't save.");
  }

  return (
    <div className="mt-3 space-y-3">
      <p className="text-xs text-muted">The client&apos;s files are read in your browser and never uploaded. Only the summary tables are saved, when you press Save. Methods follow these open-source projects: <a className="text-accent" href="https://github.com/alaiserikki-cell/RFM-Analysis" target="_blank" rel="noreferrer">RFM</a>, <a className="text-accent" href="https://github.com/alaiserikki-cell/Customer_Seg" target="_blank" rel="noreferrer">K-means</a>, <a className="text-accent" href="https://github.com/alaiserikki-cell/Olist-marketing-funnel-analysis" target="_blank" rel="noreferrer">funnel</a>, <a className="text-accent" href="https://github.com/alaiserikki-cell/AB-Testing-ROI-Analysis" target="_blank" rel="noreferrer">A/B test</a>.</p>
      {msg && <p className="text-xs font-semibold text-good">{msg}</p>}

      <details className="rounded-xl border border-line p-3" open={!!orders}>
        <summary className="cursor-pointer font-semibold">Customer segments from order data {datasets.rfm && <span className="text-xs font-normal text-good">saved: {datasets.rfm.customers} customers</span>}</summary>
        <p className="mt-1 text-xs text-muted">Upload a CSV with one row per order: customer ID, date and amount. Uses RFM scoring and K-means clustering.</p>
        <input
          type="file"
          accept=".csv"
          className="mt-2 block text-sm"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const l = await loadCsv(f);
            setOrders(l);
            setOc({ customer: guessColumn(l.headers, ["customerid", "customer", "user", "buyer", "email"]), date: guessColumn(l.headers, ["orderdate", "date", "created", "time"]), amount: guessColumn(l.headers, ["amount", "total", "revenue", "sales", "value", "price"]) });
          }}
        />
        {orders && (
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            <Pick label="Customer ID" value={oc.customer} headers={orders.headers} onChange={(customer) => setOc({ ...oc, customer })} />
            <Pick label="Order date" value={oc.date} headers={orders.headers} onChange={(date) => setOc({ ...oc, date })} />
            <Pick label="Amount" value={oc.amount} headers={orders.headers} onChange={(amount) => setOc({ ...oc, amount })} />
          </div>
        )}
        {rfm && "error" in rfm && <p className="mt-2 text-sm text-bad">{rfm.error}</p>}
        {rfm && !("error" in rfm) && (
          <div className="mt-3">
            <p>{rfm.customers} customers, {rfm.orders} orders. <b>{rfm.repeatRate}%</b> bought more than once.{rfm.skipped > 0 && ` Skipped ${rfm.skipped} row(s) with an unreadable value.`}</p>
            <h4 className="mt-2 text-xs font-semibold">RFM segments</h4>
            <Segments rows={rfm.segments} />
            {rfm.clusters ? (
              <>
                <h4 className="mt-3 text-xs font-semibold">K-means clusters: a data-driven check on those segments</h4>
                <Segments rows={rfm.clusters} />
              </>
            ) : <p className="mt-2 text-xs text-muted">Clusters need at least 40 customers.</p>}
            {rfm.customers < 100 && <p className="mt-2 text-xs font-semibold text-bad">Under 100 customers: treat these segments as rough.</p>}
            <button onClick={() => save({ rfm: { fileRows: rfm.fileRows, customers: rfm.customers, orders: rfm.orders, repeatRate: rfm.repeatRate, segments: rfm.segments, clusters: rfm.clusters } }, "Segment summary saved.")} className="btn-ghost mt-2">Save summary to project</button>
          </div>
        )}
        {!orders && datasets.rfm && <Segments rows={datasets.rfm.segments as SegmentRow[]} />}
      </details>

      <details className="rounded-xl border border-line p-3" open={!!fn}>
        <summary className="cursor-pointer font-semibold">Channel funnel {datasets.funnel && <span className="text-xs font-normal text-good">saved: {datasets.funnel.totalLeads} leads</span>}</summary>
        <p className="mt-1 text-xs text-muted">Upload a CSV with one row per channel (channel, leads, wins), or one row per lead (channel, won yes/no). It also tells you when channels can&apos;t really be told apart.</p>
        <input
          type="file"
          accept=".csv"
          className="mt-2 block text-sm"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (!f) return;
            const l = await loadCsv(f);
            setFn(l);
            setFc({ channel: guessColumn(l.headers, ["channel", "source", "origin", "medium"]), leads: guessColumn(l.headers, ["leads", "visits", "sessions", "signups", "users"]), wins: guessColumn(l.headers, ["wins", "won", "conversions", "converted", "orders", "purchases", "transactions"]), days: guessColumn(l.headers, ["days", "cycle"]) });
          }}
        />
        {fn && (
          <div className="mt-2 grid gap-2 sm:grid-cols-4">
            <Pick label="Channel" value={fc.channel} headers={fn.headers} onChange={(channel) => setFc({ ...fc, channel })} />
            <Pick label="Leads count (if one row per channel)" value={fc.leads} headers={fn.headers} onChange={(leads) => setFc({ ...fc, leads })} optional />
            <Pick label="Wins, or won yes/no" value={fc.wins} headers={fn.headers} onChange={(wins) => setFc({ ...fc, wins })} />
            <Pick label="Days to close" value={fc.days} headers={fn.headers} onChange={(days) => setFc({ ...fc, days })} optional />
          </div>
        )}
        {funnel && (
          <div className="mt-3 overflow-x-auto">
            <p>{funnel.totalLeads} leads, {funnel.totalWins} wins, {funnel.overallRate}% overall.{funnel.skipped > 0 && ` Skipped ${funnel.skipped} row(s).`}</p>
            <table className="mt-2 w-full text-left text-xs">
              <thead className="text-muted"><tr>{["Channel", "Leads", "Wins", "Rate (95% range)", "% of leads", "% of wins", "Against the best", "Median days"].map((h) => <th key={h} className="py-1 pr-3 font-semibold">{h}</th>)}</tr></thead>
              <tbody className="divide-y divide-line">
                {funnel.channels.map((c: FunnelRow) => <tr key={c.channel}>{[c.channel, c.leads, c.wins, `${c.rate}% (${c.low}–${c.high})`, `${c.leadShare}%`, `${c.winShare}%`, c.vsBest, c.medianDays ?? "n/a"].map((v, i) => <td key={i} className="py-1 pr-3">{v}</td>)}</tr>)}
              </tbody>
            </table>
            <button onClick={() => save({ funnel: { totalLeads: funnel.totalLeads, totalWins: funnel.totalWins, overallRate: funnel.overallRate, channels: funnel.channels } }, "Funnel summary saved.")} className="btn-ghost mt-2">Save summary to project</button>
          </div>
        )}
      </details>

      <details className="rounded-xl border border-line p-3" open={!!abResult}>
        <summary className="cursor-pointer font-semibold">A/B test result {!!datasets.abTests?.length && <span className="text-xs font-normal text-good">saved: {datasets.abTests.length}</span>}</summary>
        <p className="mt-1 text-xs text-muted">Enter reach and conversions for each version. Uses a two-proportion z-test.</p>
        <input value={ab.name} onChange={(e) => setAb({ ...ab, name: e.target.value })} placeholder="Test name, e.g. Trust vs deals message" className="mt-2 w-full rounded-lg border border-line px-3 py-1.5 text-sm" />
        <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {([["aN", "A: people reached"], ["aX", "A: conversions"], ["bN", "B: people reached"], ["bX", "B: conversions"]] as const).map(([k, label]) => (
            <label key={k} className="text-xs font-semibold text-muted">
              {label}
              <input type="number" min={0} value={ab[k]} onChange={(e) => setAb({ ...ab, [k]: e.target.value })} className="mt-1 w-full rounded-lg border border-line px-2 py-1.5 text-sm font-normal text-ink" />
            </label>
          ))}
        </div>
        {abResult ? (
          <div className="mt-2">
            <p>A {abResult.aRate}%, B {abResult.bRate}%. Difference {abResult.diffPoints} points (95% range {abResult.ciLow} to {abResult.ciHigh}){abResult.p != null && `, p = ${abResult.p}`}.</p>
            <p className={`font-semibold ${abResult.significant && !abResult.lowCounts ? "text-good" : "text-bad"}`}>{abResult.verdict}</p>
            <button
              onClick={() => save({ abTest: { name: ab.name.trim() || "Unnamed test", aN: Number(ab.aN), aX: Number(ab.aX), bN: Number(ab.bN), bX: Number(ab.bX), aRate: abResult.aRate, bRate: abResult.bRate, p: abResult.p, verdict: abResult.verdict } }, "Test saved.")}
              className="btn-ghost mt-2"
            >
              Save test to project
            </button>
          </div>
        ) : ab.aN && ab.aX && ab.bN && ab.bX ? <p className="mt-2 text-sm text-bad">Check the numbers: conversions can&apos;t exceed people reached.</p> : null}
      </details>
    </div>
  );
}
