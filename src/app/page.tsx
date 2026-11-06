import Link from "next/link";
import { desc, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import SearchBox, { type Example } from "@/components/SearchBox";
import FeatureTabs from "@/components/FeatureTabs";

export const dynamic = "force-dynamic";

const FALLBACK_EXAMPLES: Example[] = [{ label: "Bombay Shaving Company" }, { label: "Mamaearth" }, { label: "boAt" }];

async function getExamples(): Promise<Example[]> {
  if (!db) return FALLBACK_EXAMPLES;
  try {
    const rows = await db.select().from(schema.featuredBrands).orderBy(desc(schema.featuredBrands.createdAt)).limit(3);
    return rows.length ? rows.map((r) => ({ label: r.name, channelId: r.channelId, thumbnail: r.thumbnail })) : FALLBACK_EXAMPLES;
  } catch {
    return FALLBACK_EXAMPLES;
  }
}

/** Live counts from the DB; nothing on this strip is estimated. */
async function getStats() {
  if (!db) return null;
  try {
    const [[b], [c], [a]] = await Promise.all([
      db.select({ n: sql<number>`count(*)::int` }).from(schema.analyses),
      db.select({ n: sql<number>`count(*)::int` }).from(schema.cards),
      db.select({ n: sql<number>`count(distinct ${schema.cardEvents.cardId})::int` }).from(schema.cardEvents),
    ]);
    return { brands: b.n, cards: c.n, acted: a.n };
  } catch {
    return null;
  }
}

export default async function Home() {
  const [examples, stats] = await Promise.all([getExamples(), getStats()]);
  return (
    <main>
      {/* Hero */}
      <section id="analyze" className="relative scroll-mt-16 overflow-hidden">
        <div className="pointer-events-none absolute inset-x-0 -top-40 h-[520px] bg-[radial-gradient(60%_60%_at_50%_30%,var(--color-tint),transparent)]" />
        <div className="relative mx-auto max-w-6xl px-4 pb-20 pt-16 text-center sm:px-6 sm:pt-24">
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold text-muted shadow-soft">
            <span className="h-1.5 w-1.5 rounded-full bg-accent" /> No login · runs only when you hit Analyze
          </span>
          <h1 className="mx-auto mt-6 max-w-4xl text-4xl font-extrabold leading-[1.08] tracking-tight text-ink sm:text-6xl">
            Marketing cards, ready to approve.
            <br />
            <span className="text-accent">Built from your own YouTube and website.</span>
          </h1>
          <p className="mx-auto mt-5 max-w-2xl text-base text-muted sm:text-lg">
            Type a brand name or website. You get six cards (reel ideas, ads made from your real products, a photo brief, a title fix), each backed by your
            own videos. Approve, improve, remix or skip them in about two minutes.
          </p>
          <div className="mt-10">
            <SearchBox examples={examples} />
          </div>
          <p className="mt-6 text-sm text-muted">
            Researching a company&apos;s customers instead?{" "}
            <Link href="/company" className="font-semibold text-accent hover:text-accent-dark">Get a full customer analysis →</Link>
          </p>
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="mx-auto max-w-6xl scroll-mt-20 px-4 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { n: "1", t: "Point us at the brand", d: "Brand name, @handle, channel link or website. If it's a name, you pick the right channel from the top matches." },
            { n: "2", t: "We read your channel and products", d: "Your recent videos and what lifted above the channel median, plus real products, prices, logo and colors from your store." },
            { n: "3", t: "Approve, improve, remix or skip", d: "Every card shows why it was made. Your choices shape the next six." },
          ].map((s) => (
            <div key={s.n} className="card p-6">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-tint text-sm font-bold text-accent">{s.n}</span>
              <h3 className="mt-4 font-bold text-ink">{s.t}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-muted">{s.d}</p>
            </div>
          ))}
        </div>
      </section>

      {/* What you can do */}
      <section className="mx-auto mt-24 max-w-6xl px-4 sm:px-6">
        <div className="mx-auto max-w-2xl text-center">
          <p className="text-sm font-semibold uppercase tracking-wider text-accent">What you can do</p>
          <h2 className="mt-2 text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">From one search to ready cards</h2>
        </div>
        <div className="mt-10">
          <FeatureTabs />
        </div>
      </section>

      {/* Stat cards + comparison */}
      <section className="mx-auto mt-24 max-w-6xl px-4 sm:px-6">
        <div className="grid gap-4 sm:grid-cols-3">
          {[
            { k: stats?.brands, l: "brands analyzed" },
            { k: stats?.cards, l: "cards generated" },
            { k: stats?.acted, l: "cards acted on" },
          ].map((s) => (
            <div key={s.l} className="card p-6">
              <div className="text-3xl font-extrabold tracking-tight text-ink">{s.k == null ? "not available" : s.k.toLocaleString("en-IN")}</div>
              <div className="mt-1 text-sm text-muted">{s.l}</div>
            </div>
          ))}
        </div>

        <div className="card mt-6 overflow-hidden">
          <div className="border-b border-line bg-tint-2 px-6 py-4">
            <h3 className="font-bold text-ink">How each video is benchmarked</h3>
            <p className="text-sm text-muted">Every video is compared with its own channel, not with other brands.</p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs uppercase tracking-wider text-muted">
                <tr>
                  <th className="px-6 py-3 font-semibold">Measure</th>
                  <th className="px-6 py-3 font-semibold">Compared against</th>
                  <th className="px-6 py-3 font-semibold">Why it matters</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                <tr><td className="px-6 py-3 font-semibold">Lift</td><td className="px-6 py-3">Median views of the same format (Shorts vs long-form)</td><td className="px-6 py-3 text-muted">A Short isn&apos;t judged against a 20-minute video.</td></tr>
                <tr><td className="px-6 py-3 font-semibold">Like and comment rate</td><td className="px-6 py-3">Per view, channel median</td><td className="px-6 py-3 text-muted">Separates reach from reaction.</td></tr>
                <tr><td className="px-6 py-3 font-semibold">Title patterns</td><td className="px-6 py-3">Videos with vs without the pattern</td><td className="px-6 py-3 text-muted">Numbers, questions, Hinglish, offers.</td></tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </main>
  );
}
