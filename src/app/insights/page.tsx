import Link from "next/link";
import { db, schema } from "@/db";
import { median } from "@/lib/stats";

export const dynamic = "force-dynamic";

const TYPES = [
  ["reel_idea", "Reel ideas"],
  ["static_ad", "Static ads"],
  ["product_photo", "Product photos"],
  ["title_fix", "Title fixes"],
] as const;
const MIN_N = 5;

const top = (xs: string[], k = 3) => {
  const m = new Map<string, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, k);
};

// What gets approved, by brand category and card type. Every number is counted here from the DB.
export default async function Insights() {
  const [events, feedback] = db ? await Promise.all([db.select().from(schema.cardEvents), db.select().from(schema.feedback)]) : [[], []];
  const decided = events.filter((e) => e.action === "approve" || e.action === "skip");
  const categories = [...new Set([...decided.map((e) => e.category ?? "not available"), ...feedback.map((f) => f.category ?? "not available")])].sort();
  const empty = !events.length && !feedback.length;

  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wider text-accent">Insights</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight">What gets approved</h1>
          <p className="mt-1 text-sm text-muted">{empty ? "Nothing logged yet." : `${events.length} card actions and ${feedback.length} survey answers so far. Cells with fewer than ${MIN_N} decisions are greyed out.`}</p>
        </div>
        <div className="flex gap-2">
          <a href="/api/export?table=card_events" className="btn-ghost">Export card_events CSV</a>
          <a href="/api/export?table=feedback" className="btn-ghost">Export feedback CSV</a>
        </div>
      </div>

      {/* Category x card type */}
      <div className="card mt-6 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="border-b border-line bg-tint-2 text-xs uppercase tracking-wider text-muted">
            <tr>
              <th className="px-4 py-3">Brand category</th>
              {TYPES.map(([, label]) => (
                <th key={label} className="px-4 py-3">{label}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {empty ? (
              <tr>
                <td className="px-4 py-6 text-muted">e.g. men&apos;s grooming</td>
                {TYPES.map(([t]) => (
                  <td key={t} className="px-4 py-6 text-muted/50">— approved · n = —</td>
                ))}
              </tr>
            ) : (
              categories.map((cat) => (
                <tr key={cat}>
                  <td className="px-4 py-3 font-medium">{cat}</td>
                  {TYPES.map(([t]) => {
                    const cell = decided.filter((e) => (e.category ?? "not available") === cat && e.cardType === t);
                    const n = cell.length;
                    const rate = n ? Math.round((cell.filter((e) => e.action === "approve").length / n) * 100) : null;
                    return (
                      <td key={t} className={`px-4 py-3 ${n < MIN_N ? "text-muted/50" : ""}`}>
                        {rate == null ? "—" : `${rate}% approved`} <span className="text-xs">· n = {n}</span>
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
        {empty && (
          <div className="border-t border-line px-4 py-5 text-center">
            <p className="font-semibold text-ink">Analyze a brand to start</p>
            <Link href="/" className="btn-primary mt-3">Analyze a brand</Link>
          </div>
        )}
      </div>

      {!empty && (
        <div className="mt-6 grid gap-6 lg:grid-cols-2">
          <div className="card p-5">
            <h2 className="font-bold">Top improve chips and skip reasons, by category</h2>
            <div className="mt-3 space-y-4 text-sm">
              {categories.map((cat) => {
                const ofCat = events.filter((e) => (e.category ?? "not available") === cat);
                const chips = top(ofCat.filter((e) => e.action === "improve").flatMap((e) => ((e.chips as string[] | null) ?? []).filter((c) => !c.startsWith("note:"))));
                const reasons = top(ofCat.filter((e) => e.action === "skip" && e.reason).map((e) => e.reason!));
                return (
                  <div key={cat}>
                    <p className="font-semibold">{cat}</p>
                    <p className="text-muted">Improve: {chips.length ? chips.map(([c, n]) => `${c} (${n})`).join(", ") : "none yet"}</p>
                    <p className="text-muted">Skip: {reasons.length ? reasons.map(([r, n]) => `${r} (${n})`).join(", ") : "none yet"}</p>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="space-y-6">
            <div className="card p-5">
              <h2 className="font-bold">Median seconds to decide</h2>
              <ul className="mt-3 space-y-1 text-sm">
                {TYPES.map(([t, label]) => {
                  const secs = decided.filter((e) => e.cardType === t && e.secondsToDecide != null).map((e) => e.secondsToDecide!);
                  const m = median(secs);
                  return (
                    <li key={t} className="flex justify-between">
                      <span>{label}</span>
                      <span className="text-muted">{m == null ? "—" : `${Math.round(m)}s`} · n = {secs.length}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
            <div className="card p-5">
              <h2 className="font-bold">&ldquo;Would you use cards like these every week?&rdquo;</h2>
              {!feedback.length && <p className="mt-2 text-sm text-muted">No answers yet. They come from shared links.</p>}
              <ul className="mt-3 space-y-1 text-sm">
                {categories
                  .filter((cat) => feedback.some((f) => (f.category ?? "not available") === cat))
                  .map((cat) => {
                    const fb = feedback.filter((f) => (f.category ?? "not available") === cat);
                    const count = (w: string) => fb.filter((f) => f.weekly === w).length;
                    return (
                      <li key={cat} className="flex justify-between">
                        <span>{cat}</span>
                        <span className="text-muted">yes {count("yes")} · maybe {count("maybe")} · no {count("no")}</span>
                      </li>
                    );
                  })}
              </ul>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}
