"use client";

import { useEffect, useRef, useState } from "react";
import type { CampaignIdea } from "@/lib/llm";
import { predictText, sentenceAt, spokenText, BRAIN_NOTE, NO_BRAIN, type BrainResult } from "@/lib/brain";
import BrainChart from "./BrainChart";

type BrainState = { status: "running" } | { status: "done"; r: BrainResult } | { status: "error"; message: string };

const SKIP_REASONS = ["off-brand", "wrong product", "too much effort", "done before", "weak idea"] as const;


export default function Ideas({ ideas, brand, category, brainLive }: { ideas: CampaignIdea[]; brand: string; category: string; brainLive: boolean }) {
  const [brain, setBrain] = useState<Record<string, BrainState>>({});
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    // All three scripts go to the worker in parallel; cards render right away.
    for (const idea of ideas) {
      setBrain((b) => ({ ...b, [idea.id]: { status: "running" } }));
      predictText(spokenText(idea), brainLive)
        .then((r) => setBrain((b) => ({ ...b, [idea.id]: { status: "done", r } })))
        .catch((e: Error) => setBrain((b) => ({ ...b, [idea.id]: { status: "error", message: e.message } })));
    }
  }, [ideas, brainLive]);

  return (
    <div>
      <div className="grid gap-5 lg:grid-cols-3">
        {ideas.map((idea) => (
          <IdeaCard key={idea.id} idea={idea} brand={brand} category={category} brain={brain[idea.id]} />
        ))}
      </div>
      <Comparison ideas={ideas} brain={brain} />
    </div>
  );
}

function confidenceStyle(c: CampaignIdea["confidence"]) {
  if (c === "backed by your data") return "bg-good-tint text-good";
  if (c === "partly backed") return "bg-[#fff4e0] text-[#8a5a00]";
  return "bg-[#efeafd] text-[#5b3fd1]";
}

function IdeaCard({ idea, brand, category, brain }: { idea: CampaignIdea; brand: string; category: string; brain?: BrainState }) {
  const shownAt = useRef(Date.now());
  const [mode, setMode] = useState<"view" | "edit" | "skip">("view");
  const [draft, setDraft] = useState(idea.script);
  const [done, setDone] = useState<string | null>(null);

  async function log(action: "use" | "edit" | "skip", extra: { reason?: string | null; editedText?: string | null } = {}) {
    setDone(action === "use" ? "Marked as used" : action === "edit" ? "Edit saved" : "Skipped");
    await fetch("/api/events", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        brand,
        category,
        ideaFormat: idea.format,
        action,
        reason: extra.reason ?? null,
        originalText: `${idea.hook}\n\n${idea.script}`,
        editedText: extra.editedText ?? null,
        secondsToClick: Math.round((Date.now() - shownAt.current) / 1000),
      }),
    }).catch(() => {});
  }

  return (
    <article className="card flex flex-col p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-full bg-tint px-2.5 py-0.5 text-xs font-bold text-accent-dark">{idea.format}</span>
        <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${confidenceStyle(idea.confidence)}`}>{idea.confidence}</span>
      </div>
      <h3 className="mt-3 text-lg font-extrabold leading-snug text-ink">{idea.name}</h3>

      <div className="mt-3 rounded-xl bg-tint-2 p-3">
        <p className="text-[11px] font-bold uppercase tracking-wider text-accent">Hook · first 3 seconds</p>
        <p className="mt-1 text-sm font-semibold text-ink">“{idea.hook}”</p>
      </div>

      <div className="mt-3">
        <p className="text-[11px] font-bold uppercase tracking-wider text-muted">Script</p>
        {mode === "edit" ? (
          <textarea value={draft} onChange={(e) => setDraft(e.target.value)} rows={8} className="mt-1 w-full rounded-lg border border-line p-2 text-sm outline-none focus:border-accent" />
        ) : (
          <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-ink/90">{draft}</p>
        )}
      </div>

      <dl className="mt-3 space-y-1 text-xs text-muted">
        <div><dt className="inline font-semibold text-ink">Product: </dt><dd className="inline">{idea.product}</dd></div>
        <div><dt className="inline font-semibold text-ink">Builds on: </dt><dd className="inline">{idea.buildsOnText ?? "nothing in your data yet — a new bet"}</dd></div>
      </dl>

      {/* Brain check: hidden when there's no stored result and no worker to run one */}
      {!(brain?.status === "error" && brain.message === NO_BRAIN) && <div className="mt-4 border-t border-line pt-4">
        <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-muted">Brain check</p>
        {(!brain || brain.status === "running") && (
          <div>
            <div className="skeleton h-36 w-full" />
            <p className="mt-2 flex items-center gap-2 text-xs text-muted">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-accent/30 border-t-accent" /> Running brain check…
            </p>
          </div>
        )}
        {brain?.status === "error" && <p className="rounded-lg bg-tint-2 px-3 py-4 text-center text-sm text-muted">Brain check unavailable right now</p>}
        {brain?.status === "done" && <BrainChart r={brain.r} />}
      </div>}

      {/* Actions */}
      <div className="mt-auto pt-5">
        {done ? (
          <p className="text-center text-sm font-semibold text-good">✓ {done}</p>
        ) : mode === "skip" ? (
          <div>
            <p className="mb-2 text-xs text-muted">Why skip? (optional)</p>
            <div className="flex flex-wrap gap-1.5">
              {SKIP_REASONS.map((r) => (
                <button key={r} onClick={() => log("skip", { reason: r })} className="chip !px-2.5 !py-1 !text-xs">{r}</button>
              ))}
              <button onClick={() => log("skip")} className="chip !px-2.5 !py-1 !text-xs !text-muted">just skip</button>
            </div>
          </div>
        ) : mode === "edit" ? (
          <div className="flex gap-2">
            <button onClick={() => { log("edit", { editedText: draft }); setMode("view"); }} className="btn-primary flex-1">Save edit</button>
            <button onClick={() => { setDraft(idea.script); setMode("view"); }} className="btn-ghost">Cancel</button>
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2">
            <button onClick={() => log("use")} className="btn-primary !px-2">Use it</button>
            <button onClick={() => setMode("edit")} className="btn-ghost !px-2">Edit</button>
            <button onClick={() => setMode("skip")} className="btn-ghost !px-2">Skip</button>
          </div>
        )}
      </div>
    </article>
  );
}

function Comparison({ ideas, brain }: { ideas: CampaignIdea[]; brain: Record<string, BrainState> }) {
  const done = ideas.flatMap((i) => (brain[i.id]?.status === "done" ? [{ idea: i, r: (brain[i.id] as { r: BrainResult }).r }] : []));
  const pending = ideas.some((i) => !brain[i.id] || brain[i.id].status === "running");
  if (done.length < 2) return null;
  const strongest = [...done].sort((a, b) => b.r.first3_mean - a.r.first3_mean)[0];
  const withWindow = done.filter((d) => d.r.lowest_window);
  const flattest = [...withWindow].sort((a, b) => a.r.lowest_window!.mean - b.r.lowest_window!.mean)[0];
  // Predicted responses can be negative, so bars run from the lowest opening (short) to the highest (full).
  const vals = done.map((d) => d.r.first3_mean);
  const lo = Math.min(...vals);
  const span = Math.max(...vals) - lo || 1;

  return (
    <div className="card mt-6 p-6">
      <h3 className="text-lg font-extrabold text-ink">How the ideas compare</h3>
      <p className="text-sm text-muted">Opening = mean predicted response in the first 3 seconds.{pending && " Still waiting on one idea."}</p>
      <div className="mt-4 space-y-3">
        {done.map((d) => (
          <div key={d.idea.id} className="grid grid-cols-[minmax(0,10rem)_1fr_auto] items-center gap-3 text-sm sm:grid-cols-[14rem_1fr_auto]">
            <span className="truncate font-semibold">{d.idea.name}</span>
            <div className="h-3 overflow-hidden rounded-full bg-tint-2">
              <div className={`h-full rounded-full ${d === strongest ? "bg-accent" : "bg-[#f3c3d5]"}`} style={{ width: `${20 + ((d.r.first3_mean - lo) / span) * 80}%` }} />
            </div>
            <span className="w-14 text-right font-mono text-xs text-muted">{d.r.first3_mean.toFixed(3)}</span>
          </div>
        ))}
      </div>
      <div className="mt-5 grid gap-3 md:grid-cols-2">
        <div className="rounded-xl bg-good-tint p-4 text-sm">
          <p className="font-bold text-good">Strongest opening</p>
          <p className="mt-1 text-ink">{strongest.idea.name}</p>
        </div>
        {flattest && (
          <div className="rounded-xl bg-bad-tint p-4 text-sm">
            <p className="font-bold text-bad">Flattest stretch</p>
            <p className="mt-1 text-ink">
              {flattest.idea.name}, {flattest.r.lowest_window!.start.toFixed(0)}–{flattest.r.lowest_window!.end.toFixed(0)}s
            </p>
            {(() => {
              const s = sentenceAt(spokenText(flattest.idea), flattest.r.lowest_window!.start, flattest.r);
              return s ? <p className="mt-1 text-xs italic text-muted">around: “{s}”</p> : null;
            })()}
          </div>
        )}
      </div>
      <p className="mt-4 text-[11px] leading-snug text-muted">{BRAIN_NOTE}</p>
    </div>
  );
}
