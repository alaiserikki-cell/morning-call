import { sql, desc, eq, count } from "drizzle-orm";
import { db, schema } from "@/db";

export const dynamic = "force-dynamic";

type Row = { key: string | null; action: string; n: number };

function pivot(rows: Row[]) {
  const m = new Map<string, { use: number; edit: number; skip: number; total: number }>();
  for (const r of rows) {
    const k = r.key ?? "not available";
    const e = m.get(k) ?? { use: 0, edit: 0, skip: 0, total: 0 };
    if (r.action === "use" || r.action === "edit" || r.action === "skip") e[r.action] += r.n;
    e.total += r.n;
    m.set(k, e);
  }
  return [...m.entries()].sort((a, b) => b[1].total - a[1].total);
}

export default async function Insights() {
  if (!db) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-20 text-center">
        <h1 className="text-3xl font-extrabold">Insights</h1>
        <p className="mt-3 text-muted">Connect Neon (DATABASE_URL) to start logging idea actions.</p>
      </main>
    );
  }
  const e = schema.ideaEvents;
  const n = sql<number>`count(*)::int`;
  const [byFormat, byCategory, reasons, [totals]] = await Promise.all([
    db.select({ key: e.ideaFormat, action: e.action, n }).from(e).groupBy(e.ideaFormat, e.action),
    db.select({ key: e.category, action: e.action, n }).from(e).groupBy(e.category, e.action),
    db.select({ reason: e.reason, n: count() }).from(e).where(eq(e.action, "skip")).groupBy(e.reason).orderBy(desc(count())),
    db.select({ n: count(), medianSecs: sql<number | null>`percentile_cont(0.5) within group (order by ${e.secondsToClick})` }).from(e),
  ]);

  const skipTotal = reasons.reduce((s, r) => s + r.n, 0);

  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-accent">Insights</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight">What people do with the ideas</h1>
      <p className="mt-2 text-sm text-muted">
        {totals.n} actions logged{totals.medianSecs != null ? ` · median ${Math.round(totals.medianSecs)}s from card shown to click` : ""}.
      </p>

      <div className="mt-8 grid gap-6 lg:grid-cols-2">
        <RateTable title="By idea format" rows={pivot(byFormat as Row[])} />
        <RateTable title="By brand category" rows={pivot(byCategory as Row[])} />
      </div>

      <div className="card mt-6 p-6">
        <h2 className="font-bold">Top skip reasons</h2>
        {reasons.length === 0 && <p className="mt-3 text-sm text-muted">No skips yet.</p>}
        <div className="mt-4 space-y-3">
          {reasons.map((r) => (
            <div key={r.reason ?? "none"} className="grid grid-cols-[9rem_1fr_3rem] items-center gap-3 text-sm">
              <span className="font-medium">{r.reason ?? "no reason given"}</span>
              <div className="h-2.5 overflow-hidden rounded-full bg-tint-2">
                <div className="h-full rounded-full bg-accent" style={{ width: `${(r.n / skipTotal) * 100}%` }} />
              </div>
              <span className="text-right text-muted">{r.n}</span>
            </div>
          ))}
        </div>
      </div>
    </main>
  );
}

function RateTable({ title, rows }: { title: string; rows: [string, { use: number; edit: number; skip: number; total: number }][] }) {
  const pct = (a: number, t: number) => (t ? `${Math.round((a / t) * 100)}%` : "—");
  return (
    <div className="card overflow-x-auto">
      <h2 className="border-b border-line px-5 py-3 font-bold">{title}</h2>
      {rows.length === 0 ? (
        <p className="px-5 py-4 text-sm text-muted">No actions yet.</p>
      ) : (
        <table className="w-full text-left text-sm">
          <thead className="text-xs uppercase tracking-wider text-muted">
            <tr>
              <th className="px-5 py-2"></th>
              <th className="px-5 py-2">Use</th>
              <th className="px-5 py-2">Edit</th>
              <th className="px-5 py-2">Skip</th>
              <th className="px-5 py-2">n</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {rows.map(([k, v]) => (
              <tr key={k}>
                <td className="px-5 py-2.5 font-medium">{k}</td>
                <td className="px-5 py-2.5 text-good">{pct(v.use, v.total)}</td>
                <td className="px-5 py-2.5">{pct(v.edit, v.total)}</td>
                <td className="px-5 py-2.5 text-bad">{pct(v.skip, v.total)}</td>
                <td className="px-5 py-2.5 text-muted">{v.total}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
