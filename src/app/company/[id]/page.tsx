import Link from "next/link";
import type { ReactNode } from "react";
import { getCompanyReport, NotEnoughData, type CompanyReport } from "@/lib/company/report";
import { CORE_QUESTIONS, EXPERIMENTS, PATHWAY } from "@/lib/company/insights";
import { samplePerArm } from "@/lib/company/reviews";
import { fmtNum } from "@/lib/format";

export const metadata = { title: "Customer analysis — Morning Call" };

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const dateFmt = (d: string) => new Date(d).toLocaleDateString("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" });

function Tag({ type }: { type: "Measured" | "Reported" | "Hypothesis" }) {
  const cls = type === "Measured" ? "bg-good-tint text-good" : type === "Reported" ? "bg-tint-2 text-muted" : "bg-tint text-accent-dark";
  return <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${cls}`}>{type}</span>;
}

function Section({ title, tag, children }: { title: string; tag?: "Measured" | "Reported" | "Hypothesis"; children: ReactNode }) {
  return (
    <section className="card mt-6 p-6">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="text-lg font-bold text-ink">{title}</h2>
        {tag && <Tag type={tag} />}
      </div>
      <div className="mt-3 text-sm leading-relaxed text-ink">{children}</div>
    </section>
  );
}

function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="mt-3 overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead className="text-xs uppercase tracking-wider text-muted">
          <tr>{head.map((h) => <th key={h} className="whitespace-nowrap py-2 pr-4 font-semibold">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r, i) => <tr key={i}>{r.map((c, j) => <td key={j} className="py-2 pr-4 align-top">{c}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}

function Headline({ r }: { r: CompanyReport }) {
  const f = r.findings;
  const top = f.themes[0];
  const lead = f.motivations[0];
  const last = f.periods.at(-1);
  return (
    <p className="mt-3 text-sm leading-relaxed text-ink">
      {top?.count ? <>The most common complaint in {f.lowCount} low-star reviews is <b>{top.label.toLowerCase()}</b> ({top.share}%). </> : null}
      {lead?.count ? <><b>{lead.label}</b> is the motivation mentioned most in positive reviews ({lead.share}% of {f.positiveCount}). </> : null}
      {last ? <>In the latest half-month, {last.share}% of {last.n} reviews were low-star. </> : null}
      These are public signals, so read them as leads to test.
    </p>
  );
}

function Trend({ r }: { r: CompanyReport }) {
  const max = Math.max(...r.findings.periods.map((p) => p.share), 1);
  return (
    <div className="mt-4 flex items-end gap-2" role="img" aria-label="Low-star share by half-month">
      {r.findings.periods.map((p, i) => (
        <div key={i} className="flex min-w-0 flex-1 flex-col items-center">
          <span className="text-xs font-semibold">{p.share}%</span>
          <div className="mt-1 flex h-32 w-full items-end">
            <div className={`w-full rounded-t ${i === r.findings.periods.length - 1 ? "bg-accent" : "bg-[#d8d3dc]"}`} style={{ height: `${(p.share / max) * 100}%`, minHeight: 2 }} />
          </div>
          <span className="mt-1 truncate text-[11px] text-ink">{p.label}</span>
          <span className="text-[11px] text-muted">n={p.n}</span>
        </div>
      ))}
    </div>
  );
}

export default async function CompanyReportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ vs?: string; yt?: string; fresh?: string }> }) {
  const { id: raw } = await params;
  const { vs, yt, fresh } = await searchParams;
  const id = decodeURIComponent(raw);
  let r: CompanyReport;
  try {
    r = await getCompanyReport(id, { vs, yt, fresh: fresh === "1" });
  } catch (e) {
    const known = e instanceof NotEnoughData;
    return (
      <main className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="text-2xl font-bold">Couldn&apos;t build this report</h1>
        <p className="mt-2 text-muted">{known ? (e as Error).message : "This app couldn't be read from the stores just now. Check the app is available in India, or try again in a minute."}</p>
        <Link href="/company" className="btn-primary mt-6">Try another</Link>
      </main>
    );
  }

  const f = r.findings;
  const s = r.store;
  const q = new URLSearchParams({ ...(vs ? { vs } : {}), ...(yt ? { yt } : {}), fresh: "1" }).toString();
  const name = encodeURIComponent(s.name);
  const domain = s.website ? new URL(s.website).hostname.replace(/^www\./, "") : null;

  const manual = [
    { label: "Instagram", why: "Content performance, comments, audience cities", how: "Ask the company for an insights export", url: `https://www.instagram.com/explore/search/keyword/?q=${name}` },
    { label: "LinkedIn and X", why: "Public complaints and B2B reach", how: "Page analytics, plus a manual read", url: `https://www.linkedin.com/search/results/companies/?keywords=${name}` },
    { label: "Reddit", why: "Candid opinions and competitor comparisons", how: "Search by hand", url: `https://www.reddit.com/search/?q=${name}` },
    { label: "Meta Ad Library", why: "Which paid messages are running", how: "Free manual check", url: `https://www.facebook.com/ads/library/?active_status=active&ad_type=all&country=IN&q=${name}` },
    { label: "Google Trends", why: "Search words and state-level interest", how: "Compare terms by hand", url: `https://trends.google.com/trends/explore?geo=IN&q=${name}` },
    ...(domain ? [{ label: "Trustpilot", why: "Reviews outside the app stores", how: "Read by hand", url: `https://www.trustpilot.com/review/${domain}` }] : []),
  ];

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <section className="card flex flex-col gap-5 p-6 sm:flex-row sm:items-start">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {s.icon && <img src={s.icon} alt="" referrerPolicy="no-referrer" className="h-16 w-16 rounded-xl border border-line" />}
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">{s.name}: customer analysis</h1>
          <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm text-muted">
            <span>{s.developer}</span>
            {s.website && <a href={s.website} target="_blank" rel="noreferrer" className="hover:text-accent">{domain} ↗</a>}
            <span>Data pulled {dateFmt(r.createdAt)}</span>
          </div>
          <Headline r={r} />
        </div>
        <div className="flex shrink-0 flex-col items-start gap-1 sm:items-end">
          <Link href={`/company/${encodeURIComponent(id)}?${q}`} className="btn-ghost">Re-run</Link>
          <Link href="/company" className="text-xs text-muted hover:text-accent">Wrong app? Search again</Link>
        </div>
      </section>

      <p className="mt-4 flex flex-wrap items-center gap-2 text-xs text-muted">
        How to read this: <Tag type="Measured" /> counted from public data <Tag type="Reported" /> published elsewhere, not checked here <Tag type="Hypothesis" /> our interpretation, unproven until tested
      </p>

      {r.notes.length > 0 && (
        <div className="mt-4 rounded-xl border border-line bg-tint-2 p-4 text-sm text-muted">
          <p className="font-semibold text-ink">What couldn&apos;t be read this time</p>
          <ul className="mt-1 list-disc pl-5">{r.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        </div>
      )}

      <Section title="Where this comes from" tag="Measured">
        <Table
          head={["Source", "Result", "Limit"]}
          rows={[
            ...(s.play ? [[<a key="p" href={s.play.url} target="_blank" rel="noreferrer" className="font-semibold hover:text-accent">Google Play ↗</a>, `${s.play.score?.toFixed(1) ?? "n/a"} stars, ${fmtNum(s.play.ratings)} ratings, ${s.play.installs ?? "n/a"} downloads${s.play.released ? `, released ${s.play.released}` : ""}; ${f.playCount} written reviews read`, "People who review skew extreme. English-language feed"]] : []),
            ...(s.ios ? [[<a key="i" href={s.ios.url} target="_blank" rel="noreferrer" className="font-semibold hover:text-accent">App Store ↗</a>, `${s.ios.title}: ${s.ios.score?.toFixed(1) ?? "n/a"} stars, ${fmtNum(s.ios.ratings)} ratings; ${f.iosCount} written reviews read`, "iPhone owners only. Matched by developer name"]] : []),
            ...(r.youtube ? [[<a key="y" href={`https://www.youtube.com/channel/${r.youtube.id}`} target="_blank" rel="noreferrer" className="font-semibold hover:text-accent">YouTube ↗</a>, `${r.youtube.title}: ${fmtNum(r.youtube.subscribers)} subscribers; latest ${r.youtube.sampled} videos`, "Official API. Paid views can't be separated"]] : []),
            ...(r.sitemap ? [[<a key="m" href={r.sitemap.url} target="_blank" rel="noreferrer" className="font-semibold hover:text-accent">Sitemap ↗</a>, `${fmtNum(r.sitemap.totalUrls)} page URLs`, "Shows supply, not sales"]] : []),
          ]}
        />
      </Section>

      {f.repeated.count > 0 && (
        <Section title="Check this first: reviews that repeat the same phrases" tag="Measured">
          <p>
            {f.repeated.count} of {f.repeated.positive} positive reviews repeat phrases such as {f.repeated.phrases.slice(0, 3).map((p) => `"${p}"`).join(", ")}, in bursts between {f.repeated.days[0]} and {f.repeated.days.at(-1)}
            {f.repeated.busiest[0] ? `, with ${f.repeated.busiest[0].count} on ${f.repeated.busiest[0].day}` : ""}. This fits a prompted or incentivised review drive, but doesn&apos;t prove one, so ask the company.
          </p>
          <p className="mt-2 text-muted">They are excluded from the findings below. The average of written reviews moves from {f.avgAll} to {f.avgClean} without them.</p>
        </Section>
      )}

      {f.periods.length > 1 && (
        <Section title="Low-star share over time" tag="Measured">
          <p className="text-muted">1-2 star share of written reviews by half-month. Treat bars with a small n as noise.</p>
          <Trend r={r} />
        </Section>
      )}

      <Section title="What unhappy customers complain about" tag="Measured">
        <p className="text-muted">
          Share of {f.lowCount} low-star reviews mentioning each theme, by keyword rules. Themes overlap. Check a sample before quoting.
          {r.competitors.length > 0 && " Competitors use their latest Google Play reviews, so the periods differ."}
        </p>
        <Table
          head={["Theme", s.name, ...r.competitors.map((c) => c.name.split(/[:\-–|]/)[0].trim())]}
          rows={f.themes.map((t) => [
            <div key={t.key}>
              <span className="font-medium">{t.label}</span>
              {t.examples.slice(0, 1).map((e) => <p key={e.text} className="mt-0.5 text-xs text-muted">{e.stars}★, {e.date}: &ldquo;{e.text}&rdquo;</p>)}
            </div>,
            `${t.share}%`,
            ...r.competitors.map((c) => `${c.themes.find((x) => x.key === t.key)?.share ?? 0}%`),
          ])}
        />
        <p className="mt-3 text-muted">
          The company replied to {f.replies.low}% of {f.replies.lowCount} low-star Play reviews.
          {r.competitors.map((c) => ` ${c.name.split(/[:\-–|]/)[0].trim()}: ${c.lowShare}% of its ${c.n} latest reviews were low-star (${c.from} to ${c.to}), and it replied to ${c.replied}% of them.`)}
        </p>
      </Section>

      <Section title="Why happy customers say they use it" tag="Measured">
        <p className="text-muted">Share of {f.positiveCount} positive reviews mentioning each motivation. Absence in reviews doesn&apos;t mean people don&apos;t care.</p>
        <Table head={["Motivation", "Mentions", "Share"]} rows={f.motivations.map((m) => [m.label, m.count, `${m.share}%`])} />
      </Section>

      <Section title="Geography and language" tag="Measured">
        <p>
          {f.regionalScript} of {f.total} reviews use a regional script.{" "}
          {f.cities.length ? <>Cities named: {f.cities.map((c) => `${c.city[0].toUpperCase()}${c.city.slice(1)} (${c.count})`).join(", ")}.</> : "No major city is named."}{" "}
          {r.store.otherLanguages.length > 0 && <>Regional-script reviews returned when asking Play for Hindi, Kannada, Tamil and Telugu: {r.store.otherLanguages.reduce((a, l) => a + l.count, 0)}.</>}
        </p>
        <p className="mt-2 text-muted">App reviewers aren&apos;t a sample of India, so this says little about people who don&apos;t use the app yet.</p>
        {r.competitorMentions.some((m) => m.count > 0) && <p className="mt-2">Reviews naming competitors: {r.competitorMentions.map((m) => `${m.name} (${m.count})`).join(", ")}.</p>}
      </Section>

      {r.youtube && (
        <Section title="YouTube" tag="Measured">
          <p>
            Latest {r.youtube.sampled} videos, {r.youtube.from} to {r.youtube.to}: {fmtNum(r.youtube.sampledViews)} views, median {fmtNum(r.youtube.medianViews)}, {fmtNum(r.youtube.subscribers)} subscribers, {r.youtube.regionalTitles} regional-script titles
            {r.youtube.likeRate != null && `, ${(r.youtube.likeRate * 100).toFixed(2)}% likes per view`}.
          </p>
          {r.youtube.viewsFarAboveSubs && <p className="mt-2 font-medium text-bad">The top video has over 100 times more views than the channel has subscribers. That can mean paid reach, so ask for spend before reading these numbers as organic interest.</p>}
          <Table
            head={["Video", "Views", "Likes", "Date"]}
            rows={[...r.youtube.top, ...r.youtube.low].map((v) => [
              <a key={v.id} href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer" className="hover:text-accent">{v.title}</a>,
              fmtNum(v.views),
              v.likes == null ? "hidden" : fmtNum(v.likes),
              v.date,
            ])}
          />
          <Link href={`/brand/${r.youtube.id}`} className="btn-ghost mt-4">Get marketing cards from this channel</Link>
        </Section>
      )}

      {r.sitemap && r.sitemap.topWords.length > 0 && (
        <Section title="What is listed on the website" tag="Measured">
          <p>
            {fmtNum(r.sitemap.biggestCount)} of {fmtNum(r.sitemap.totalUrls)} URLs sit under /{r.sitemap.biggestSection}. Most common words in those URLs:
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            {r.sitemap.topWords.map((w) => <span key={w.word} className="rounded-full bg-tint-2 px-2.5 py-1 text-xs">{w.word} <b>{w.share}%</b></span>)}
          </div>
          <p className="mt-2 text-muted">Listings aren&apos;t sales, and a few large sellers could explain any skew.</p>
        </Section>
      )}

      <Section title={`Hypotheses to validate${r.hypothesesSource === "rules" ? " (rule-based)" : ""}`} tag="Hypothesis">
        <p className="text-muted">Written from the measured facts shown beside each one. None is proven. Agree thresholds before seeing results, so nobody moves the goalposts.</p>
        <div className="mt-3 space-y-4">
          {r.hypotheses.map((h, i) => (
            <div key={i} className="rounded-xl border border-line p-4">
              <p className="font-semibold">H{i + 1}. {h.statement}</p>
              <ul className="mt-2 list-disc pl-5 text-xs text-muted">
                {h.evidence.map((e) => <li key={e.key}>{e.text}</li>)}
              </ul>
              {h.thin && <p className="mt-1 text-xs font-semibold text-bad">Thin evidence: fewer than 10 reviews behind this.</p>}
              <p className="mt-2"><b>Test:</b> {h.test}</p>
              <p className="mt-1"><b>Decision:</b> {h.decision}</p>
            </div>
          ))}
        </div>
      </Section>

      <Section title="Pathway to validate them" tag="Hypothesis">
        <ol className="space-y-3">
          {PATHWAY.map((p, i) => (
            <li key={p.name}>
              <p className="font-semibold">Phase {i}: {p.name}</p>
              <p className="text-muted">{p.detail}</p>
              {p.gate && <p className="mt-1 inline-block rounded-lg bg-tint px-2 py-1 text-xs font-medium text-accent-dark">Gate: {p.gate}</p>}
            </li>
          ))}
        </ol>
        <h3 className="mt-5 font-semibold">Live experiments</h3>
        <Table head={["Experiment", "What varies", "What stays fixed", "Measure"]} rows={EXPERIMENTS.map((e) => [e.name, e.varies, e.fixed, e.measure])} />
        <p className="mt-3 text-muted">
          Planning example: detecting 1.0% versus 1.5% click-through at 5% significance and 80% power takes about {fmtNum(samplePerArm(0.01, 0.015))} people reached per message. Label results below that scale as directional.
        </p>
      </Section>

      <Section title="Questions to ask before assuming anything">
        {r.questions.length > 0 && (
          <>
            <h3 className="font-semibold">Raised by this company&apos;s data</h3>
            <ul className="mt-2 space-y-2">{r.questions.map((qn) => <li key={qn.question}>{qn.question} <span className="text-muted">{qn.why}</span></li>)}</ul>
          </>
        )}
        {CORE_QUESTIONS.map((g) => (
          <div key={g.group} className="mt-4">
            <h3 className="font-semibold">{g.group}</h3>
            <ul className="mt-2 space-y-2">{g.items.map((qn) => <li key={qn.question}>{qn.question} <span className="text-muted">{qn.why}</span></li>)}</ul>
          </div>
        ))}
      </Section>

      <Section title="Not covered: check these by hand">
        <p className="text-muted">These block automated reading or have no free official route, so nothing above uses them.</p>
        <Table
          head={["Source", "What it would answer", "How"]}
          rows={[
            ...manual.map((m) => [<a key={m.label} href={m.url} target="_blank" rel="noreferrer" className="font-semibold hover:text-accent">{m.label} ↗</a>, m.why, m.how]),
            ["Order, support and return data", "Most of the hypotheses above", "Anonymised export from the company"],
            ["Customer interviews", "Why people act, including non-users", "Phase 2 of the pathway"],
          ]}
        />
      </Section>

      {r.press.length > 0 && (
        <Section title="Recent news to read" tag="Reported">
          <p className="text-muted">Headlines from a Google News search, which may include unrelated stories. Nothing in the analysis above uses them, and company figures in press are usually the company&apos;s own claims.</p>
          <ul className="mt-2 space-y-1">
            {r.press.map((n) => <li key={n.url}><a href={n.url} target="_blank" rel="noreferrer" className="hover:text-accent">{n.title} ↗</a> {n.date && <span className="text-xs text-muted">{n.date}</span>}</li>)}
          </ul>
        </Section>
      )}
    </main>
  );
}
