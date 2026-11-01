"use client";

import { useRef, useState } from "react";
import type { CampaignIdea } from "@/lib/llm";

const SKIP_REASONS = ["off-brand", "wrong product", "too much effort", "done before", "weak idea"] as const;

export default function Ideas({ ideas, brand, category }: { ideas: CampaignIdea[]; brand: string; category: string }) {
  return (
    <div className="grid gap-5 lg:grid-cols-3">
      {ideas.map((idea) => (
        <IdeaCard key={idea.id} idea={idea} brand={brand} category={category} />
      ))}
    </div>
  );
}

function confidenceStyle(c: CampaignIdea["confidence"]) {
  if (c === "backed by your data") return "bg-good-tint text-good";
  if (c === "partly backed") return "bg-[#fff4e0] text-[#8a5a00]";
  return "bg-[#efeafd] text-[#5b3fd1]";
}

function IdeaCard({ idea, brand, category }: { idea: CampaignIdea; brand: string; category: string }) {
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

