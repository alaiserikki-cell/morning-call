"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import type { Project } from "@/lib/projects/store";
import type { BasisItem } from "@/lib/projects/brief";
import DataTools from "./DataTools";

const PRIVATE = process.env.NEXT_PUBLIC_MC_PRIVATE === "1";

function Card({ n, title, children }: { n: number; title: string; children: ReactNode }) {
  return (
    <section className="card mt-6 p-5 sm:p-6">
      <h2 className="flex items-center gap-2 text-lg font-bold text-ink">
        <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-tint text-xs font-bold text-accent">{n}</span>
        {title}
      </h2>
      <div className="mt-3 text-sm leading-relaxed text-ink">{children}</div>
    </section>
  );
}

const KIND_STYLE: Record<string, string> = {
  "Client answer": "bg-tint text-accent-dark",
  "Client's brief": "bg-tint-2 text-muted",
  "Measured public data": "bg-good-tint text-good",
  "Client's data": "bg-good-tint text-good",
};

function Basis({ items }: { items: BasisItem[] }) {
  return (
    <ul className="mt-2 space-y-1">
      {items.map((b) => (
        <li key={b.ref} className="text-xs text-muted">
          <span className={`mr-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-semibold ${KIND_STYLE[b.kind] ?? ""}`}>{b.kind}</span>
          {b.text}
        </li>
      ))}
    </ul>
  );
}

export default function Workspace({ initial }: { initial: Project }) {
  const router = useRouter();
  const [p, setP] = useState(initial);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pasting, setPasting] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [filter, setFilter] = useState<"all" | "open" | "must">("all");
  const [appInput, setAppInput] = useState(initial.appId ?? "");

  const answerOf = (id: string) => p.answers.find((a) => a.questionId === id);
  const answered = p.answers.length;
  const mustOpen = p.questions.filter((q) => q.priority === "must" && !answerOf(q.id)).length;
  const stale = !!p.insights && p.insights.answeredCount !== answered;
  const shown = p.questions.filter((q) => filter === "all" || (filter === "open" && !answerOf(q.id)) || (filter === "must" && q.priority === "must"));

  function setLocal(id: string, answer: string, source: string) {
    const rest = p.answers.filter((a) => a.questionId !== id);
    setP({ ...p, answers: answer.trim() ? [...rest, { questionId: id, answer, source, updatedAt: new Date().toISOString() }] : rest });
  }

  async function saveOne(id: string, answer: string) {
    if ((answerOf(id)?.answer ?? "") === answer.trim()) return;
    setLocal(id, answer, "typed");
    const res = await fetch(`/api/projects/${p.id}/answers`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind: "typed", id, answer }) });
    if (!res.ok) setError("That answer didn't save. Try again.");
  }

  async function importAnswers(kind: "csv" | "text", text: string) {
    setBusy("import");
    setError(null);
    setNotice(null);
    try {
      const res = await fetch(`/api/projects/${p.id}/answers`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ kind, text }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      const how = j.method === "ai-quotes" ? " Matched by AI using the client's exact words, so check each one is under the right question." : "";
      setNotice(`Imported ${j.saved} answer${j.saved === 1 ? "" : "s"}.${j.unmatched ? ` ${j.unmatched} couldn't be matched and were left out.` : ""}${j.kept ? ` ${j.kept} matched questions already had answers, so those were kept.` : ""}${how}`);
      setPasting("");
      if (j.answers) setP((cur) => ({ ...cur, answers: j.answers }));
      router.refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : "The import failed.");
    }
    setBusy(null);
  }

  async function generate() {
    setBusy("insights");
    setError(null);
    try {
      const res = await fetch(`/api/projects/${p.id}/insights`, { method: "POST" });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setP({ ...p, insights: j.insights });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Hypotheses couldn't be written.");
    }
    setBusy(null);
  }

  async function linkApp() {
    const res = await fetch(`/api/projects/${p.id}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ appId: appInput.trim() || null }) });
    const j = await res.json();
    if (res.ok) {
      setP({ ...p, appId: j.appId });
      setNotice(j.appId ? "Company analysis linked. It will feed the next hypotheses." : "Link removed.");
    }
  }

  async function remove() {
    if (!window.confirm(`Delete ${p.clientName} and all its answers? This can't be undone.`)) return;
    const res = await fetch(`/api/projects/${p.id}`, { method: "DELETE" });
    if (res.ok) {
      router.push("/projects");
      router.refresh();
    } else setError("It couldn't be deleted. Try again.");
  }

  const clientLink = typeof window === "undefined" ? `/q/${p.answerToken}` : `${window.location.origin}/q/${p.answerToken}`;

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-accent">Client project</p>
          <h1 className="text-3xl font-extrabold tracking-tight text-ink">{p.clientName}</h1>
        </div>
        <a href={`/api/projects/${p.id}/export`} className="btn-ghost">Download summary</a>
      </div>
      <div className="mt-2 flex flex-wrap items-center gap-3 text-xs text-muted">
        <span>{PRIVATE ? "Stored only on this computer." : "Keep this page's link private: anyone who has it can open the project."}</span>
        <button onClick={remove} className="font-semibold text-bad hover:underline">Delete project</button>
      </div>

      {notice && <p className="mt-4 rounded-xl bg-good-tint p-3 text-sm text-good">{notice}</p>}
      {error && <p className="mt-4 rounded-xl bg-bad-tint p-3 text-sm text-bad">{error}</p>}

      <Card n={1} title="What the client actually said">
        <p>{p.brief.summary}</p>
        {p.brief.readChars && <p className="mt-2 rounded-lg bg-bad-tint p-2 text-xs font-semibold text-bad">Only the first {p.brief.readChars.toLocaleString("en-IN")} of {p.statement.length.toLocaleString("en-IN")} characters were read, because the local AI has limited room. Anything later in the statement isn&apos;t reflected here.</p>}
        {[["Goals", p.brief.goals], ["Stated as true, not yet verified", p.brief.facts], ["What they expect to receive", p.brief.deliverables]].map(([label, items]) =>
          (items as { text: string; quote: string }[]).length ? (
            <div key={label as string} className="mt-4">
              <h3 className="font-semibold">{label as string}</h3>
              <ul className="mt-1 space-y-1.5">
                {(items as { text: string; quote: string }[]).map((g) => (
                  <li key={g.quote}>{g.text} <span className="text-xs text-muted">&ldquo;{g.quote}&rdquo;</span></li>
                ))}
              </ul>
            </div>
          ) : null,
        )}
        <p className="mt-3 text-xs text-muted">Each quote above was checked against the statement. {p.brief.droppedForNoQuote > 0 && `${p.brief.droppedForNoQuote} item${p.brief.droppedForNoQuote === 1 ? " was" : "s were"} removed because the words weren't really in it.`}</p>
        {p.brief.assumptions.length > 0 && (
          <div className="mt-4 rounded-xl bg-tint-2 p-3">
            <h3 className="font-semibold">Being assumed, and not established</h3>
            <ul className="mt-1 list-disc pl-5">{p.brief.assumptions.map((a) => <li key={a}>{a}</li>)}</ul>
          </div>
        )}
        <details className="mt-3 text-xs text-muted">
          <summary className="cursor-pointer font-semibold">Full problem statement</summary>
          <p className="mt-2 whitespace-pre-wrap">{p.statement}</p>
        </details>
      </Card>

      <Card n={2} title="Clarifying questions">
        <div className="rounded-xl border border-line p-3">
          <p className="font-semibold">Send to the client</p>
          <p className="text-xs text-muted">{PRIVATE ? "Private mode runs only on this computer, so a client can't open a link. Send the CSV, then import their answers below." : "This link shows only the questions, not your notes or the rest of this project. Answers appear below when you reload."}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {!PRIVATE && <button
              onClick={async () => {
                await navigator.clipboard.writeText(clientLink);
                setCopied(true);
              }}
              className="btn-primary"
            >
              {copied ? "Link copied" : "Copy client link"}
            </button>}
            <a href={`/api/projects/${p.id}/export?as=csv`} className="btn-ghost">Download questions (CSV)</a>
          </div>
        </div>

        <div className="mt-3 rounded-xl border border-line p-3">
          <p className="font-semibold">Import their answers</p>
          <p className="text-xs text-muted">Upload the CSV with the answer column filled, or paste their reply. Numbered replies (Q1, Q2…) match directly. CSV and numbered imports replace earlier answers to the same question. Other replies are matched by AI using their exact words, and only fill empty questions.</p>
          <label className="btn-ghost mt-2 cursor-pointer">
            Upload answers CSV
            <input
              type="file"
              accept=".csv"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) await importAnswers("csv", await f.text());
                e.target.value = "";
              }}
            />
          </label>
          <textarea value={pasting} onChange={(e) => setPasting(e.target.value)} rows={3} placeholder="Or paste the client's email or message here…" className="mt-2 w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-accent/60" />
          <button onClick={() => importAnswers("text", pasting)} disabled={!pasting.trim() || busy === "import"} className="btn-ghost mt-1">{busy === "import" ? "Importing…" : "Import pasted reply"}</button>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          <span className="font-semibold">{answered} of {p.questions.length} answered</span>
          {(["all", "open", "must"] as const).map((f) => (
            <button key={f} onClick={() => setFilter(f)} className={`rounded-full px-2.5 py-1 text-xs font-semibold ${filter === f ? "bg-accent text-white" : "bg-tint-2 text-muted"}`}>
              {f === "all" ? "All" : f === "open" ? "Unanswered" : "Must answer"}
            </button>
          ))}
        </div>

        <div className="mt-3 space-y-3">
          {shown.map((q) => {
            const a = answerOf(q.id);
            return (
              <div key={q.id} className="rounded-xl border border-line p-3">
                <p className="font-medium">
                  {q.id}. {q.question}
                  <span className="ml-2 rounded-full bg-tint-2 px-2 py-0.5 text-[11px] font-semibold text-muted">{q.dimension}</span>
                  {q.priority === "must" && <span className="ml-1 rounded-full bg-tint px-2 py-0.5 text-[11px] font-semibold text-accent-dark">Must answer</span>}
                </p>
                {q.followUp && <p className="mt-1 text-sm"><span className="font-semibold">Then ask:</span> {q.followUp}</p>}
                <p className="mt-1 text-xs text-muted">{q.why}{q.assumption ? ` Removes the assumption: ${q.assumption}` : ""}</p>
                {q.listenFor && <p className="mt-1 text-xs text-muted"><span className="font-semibold text-ink">Listen for:</span> {q.listenFor}</p>}
                <textarea key={a?.updatedAt ?? "new"} defaultValue={a?.answer ?? ""} onBlur={(e) => saveOne(q.id, e.target.value)} rows={2} placeholder="Answer…" className="mt-2 w-full rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-accent/60" />
                {a && <p className="text-[11px] text-muted">Source: {a.source === "client-link" ? "client's link" : a.source === "csv" ? "CSV import" : a.source === "pasted-text" ? "pasted reply" : "typed here"}</p>}
              </div>
            );
          })}
        </div>
      </Card>

      <Card n={3} title="Add evidence (optional)">
        <div className="rounded-xl border border-line p-3">
          <p className="font-semibold">Public customer data</p>
          <p className="text-xs text-muted">Paste the client&apos;s Play Store or App Store link or package, or <a href="/company" target="_blank" className="text-accent">find it here</a>. Its review findings feed the hypotheses.</p>
          <div className="mt-2 flex gap-2">
            <input value={appInput} onChange={(e) => setAppInput(e.target.value)} placeholder="e.g. com.zercle.circle" className="min-w-0 flex-1 rounded-lg border border-line px-3 py-2 text-sm outline-none focus:border-accent/60" />
            <button onClick={linkApp} className="btn-ghost">Link</button>
          </div>
          {p.appId && <a href={`/company/${encodeURIComponent(p.appId)}`} target="_blank" className="mt-2 inline-block text-xs font-semibold text-accent">Open company analysis ↗</a>}
        </div>
        <DataTools projectId={p.id} datasets={p.datasets} onChange={(datasets) => setP((cur) => ({ ...cur, datasets }))} />
      </Card>

      <Card n={4} title="Diagnosis and hypotheses">
        <p className="text-muted">Built only from the answers and evidence above. {mustOpen > 0 ? `${mustOpen} must-answer question${mustOpen === 1 ? " is" : "s are"} still open, so expect gaps.` : "All must-answer questions are in."}</p>
        <button onClick={generate} disabled={busy === "insights"} className="btn-primary mt-3">{busy === "insights" ? (PRIVATE ? "Writing. This can take several minutes…" : "Writing, up to a minute…") : p.insights ? "Update from latest answers" : "Write hypotheses"}</button>
        {stale && <p className="mt-2 text-xs font-semibold text-bad">Answers have changed since these were written. Update them.</p>}

        {p.insights && (
          <div className="mt-5">
            <p className="text-xs text-muted">
              Written from {p.insights.answeredCount} of {p.insights.totalQuestions} answers
              {p.insights.usedCompanyData ? ", the linked company analysis" : ""}
              {p.insights.usedClientData.length ? `, and the client's ${p.insights.usedClientData.join(", ")}` : ""}.
            </p>
            <h3 className="mt-4 font-semibold">Diagnosis</h3>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              {p.insights.diagnosis.map((d) => (
                <div key={d.dimension} className="rounded-xl border border-line p-3">
                  <p className="font-semibold">{d.dimension}: <span className={d.status === "Unknown" ? "text-muted" : "text-accent-dark"}>{d.status}</span></p>
                  <p className="mt-1">{d.finding}</p>
                  <Basis items={d.basis} />
                </div>
              ))}
            </div>
            <h3 className="mt-5 font-semibold">Hypotheses, all unproven</h3>
            {p.insights.hypotheses.length === 0 && <p className="mt-2 text-sm font-semibold text-bad">None could be tied to real evidence, so none are shown. Add more answers or data, then update.</p>}
            <div className="mt-2 space-y-3">
              {p.insights.hypotheses.map((h, i) => (
                <div key={i} className="rounded-xl border border-line p-3">
                  <p className="font-semibold">H{i + 1}. {h.statement}</p>
                  <Basis items={h.basis} />
                  {h.onlyAssumption && <p className="mt-1 text-xs font-semibold text-bad">Rests only on what the brief says, with no answer or data behind it.</p>}
                  <p className="mt-2"><b>Test:</b> {h.test}</p>
                  <p className="mt-1"><b>Decision:</b> {h.decision}</p>
                </div>
              ))}
            </div>
            {p.insights.stillAssumed.length > 0 && (
              <div className="mt-5 rounded-xl bg-tint-2 p-3">
                <h3 className="font-semibold">Still assumed until answered</h3>
                <ul className="mt-1 list-disc pl-5">{p.insights.stillAssumed.map((a) => <li key={a.id}>{a.id}: {a.question}</li>)}</ul>
              </div>
            )}
          </div>
        )}
      </Card>
    </main>
  );
}
