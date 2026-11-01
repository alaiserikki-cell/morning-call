import Link from "next/link";
import { desc, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Analysis } from "@/lib/analyze";

export const dynamic = "force-dynamic";

const fmtTime = (s: number) => (s >= 60 ? `${Math.floor(s / 60)}m ${s % 60}s` : `${s}s`);

// Every share link: opened or not, cards acted on, approvals, total decision time. All from the DB.
export default async function LinksPage() {
  if (!db) return <main className="mx-auto max-w-3xl px-4 py-20 text-center text-muted">Connect Neon to see share links.</main>;
  const links = await db.select().from(schema.shareLinks).orderBy(desc(schema.shareLinks.createdAt));
  const tokens = links.map((l) => l.token);
  const brandIds = [...new Set(links.map((l) => l.brandId))];
  const [events, analyses, viewers, feedback] = tokens.length
    ? await Promise.all([
        db.select().from(schema.cardEvents).where(inArray(schema.cardEvents.shareToken, tokens)),
        db.select({ id: schema.analyses.id, data: schema.analyses.data }).from(schema.analyses).where(inArray(schema.analyses.id, brandIds)),
        db.select().from(schema.viewers).where(inArray(schema.viewers.shareToken, tokens)),
        db.select().from(schema.feedback).where(inArray(schema.feedback.shareToken, tokens)),
      ])
    : [[], [], [], []];
  const brandName = new Map(analyses.map((a) => [a.id, (a.data as Analysis).brandName]));

  return (
    <main className="mx-auto max-w-6xl px-4 py-12 sm:px-6">
      <p className="text-xs font-semibold uppercase tracking-wider text-accent">Share links</p>
      <h1 className="mt-1 text-3xl font-extrabold tracking-tight">Who looked at your cards</h1>
      {!links.length && <p className="mt-6 text-muted">No share links yet. Open a brand and use &ldquo;Share this feed&rdquo;.</p>}
      {links.length > 0 && (
        <div className="card mt-6 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line bg-tint-2 text-xs uppercase tracking-wider text-muted">
              <tr>
                <th className="px-4 py-3">Brand / link</th>
                <th className="px-4 py-3">Opened</th>
                <th className="px-4 py-3">Cards acted on</th>
                <th className="px-4 py-3">Approvals</th>
                <th className="px-4 py-3">Total time</th>
                <th className="px-4 py-3">Viewers</th>
                <th className="px-4 py-3">Weekly use?</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {links.map((l) => {
                const ev = events.filter((e) => e.shareToken === l.token);
                const acted = new Set(ev.map((e) => e.cardId)).size;
                const approvals = ev.filter((e) => e.action === "approve").length;
                const secs = ev.reduce((s, e) => s + (e.secondsToDecide ?? 0), 0);
                const vs = viewers.filter((v) => v.shareToken === l.token);
                const fb = feedback.filter((f) => f.shareToken === l.token);
                return (
                  <tr key={l.token}>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{brandName.get(l.brandId) ?? l.brandId}</p>
                      <Link href={`/f/${l.token}`} className="text-xs text-accent hover:underline">/f/{l.token}</Link>
                      <p className="text-xs text-muted">{l.createdAt.toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" })}</p>
                    </td>
                    <td className="px-4 py-3">{l.opens > 0 ? `yes (${l.opens})` : "no"}</td>
                    <td className="px-4 py-3">{acted}</td>
                    <td className="px-4 py-3">{approvals}</td>
                    <td className="px-4 py-3">{ev.length ? fmtTime(secs) : "—"}</td>
                    <td className="px-4 py-3 text-xs">{vs.length ? vs.map((v) => [v.name, v.role].filter(Boolean).join(", ") || "anonymous").join("; ") : "—"}</td>
                    <td className="px-4 py-3 text-xs">{fb.length ? fb.map((f) => f.weekly ?? "—").join(", ") : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </main>
  );
}
