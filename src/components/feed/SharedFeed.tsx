"use client";

import { useEffect, useState } from "react";
import type { Card } from "@/lib/cards";
import { ROLES, type Role } from "@/lib/card-constants";
import { viewerId } from "@/lib/viewer";
import Feed from "./Feed";
import type { FeedContext } from "./types";

/** A /f/ link: optional name + role on first visit, the cards, then a two-question survey. */
export default function SharedFeed({ cards, ctx }: { cards: Card[]; ctx: FeedContext }) {
  const [intro, setIntro] = useState(false);
  const [name, setName] = useState("");
  const [role, setRole] = useState<Role | null>(null);

  useEffect(() => {
    // Show the intro once per browser.
    if (!document.cookie.includes("mc_intro=1")) setIntro(true);
  }, []);

  function finishIntro(save: boolean) {
    document.cookie = "mc_intro=1; path=/; max-age=31536000; samesite=lax";
    setIntro(false);
    if (save && (name.trim() || role)) {
      fetch("/api/viewers", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ viewerId: viewerId(), name: name.trim() || null, role, shareToken: ctx.shareToken }) }).catch(() => {});
    }
  }

  if (intro) {
    return (
      <div className="card mx-auto max-w-md p-6">
        <h2 className="text-lg font-extrabold text-ink">Before you start (optional)</h2>
        <p className="mt-1 text-sm text-muted">So the team knows whose thumbs-up this is.</p>
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={80} placeholder="Your name" className="mt-4 w-full rounded-full border border-line px-4 py-2 text-sm outline-none focus:border-accent" />
        <div className="mt-3 flex flex-wrap gap-1.5">
          {ROLES.map((r) => (
            <button key={r} onClick={() => setRole(role === r ? null : r)} className={`chip !px-3 !py-1 !text-xs ${role === r ? "!border-accent !bg-tint !text-accent-dark" : ""}`}>
              {r}
            </button>
          ))}
        </div>
        <div className="mt-5 flex gap-2">
          <button onClick={() => finishIntro(true)} className="btn-primary flex-1">Show me the cards</button>
          <button onClick={() => finishIntro(false)} className="btn-ghost">Skip</button>
        </div>
      </div>
    );
  }

  return <Feed initialCards={cards} ctx={ctx} shared endSlot={<Survey shareToken={ctx.shareToken ?? ""} />} />;
}

function Survey({ shareToken }: { shareToken: string }) {
  const [weekly, setWeekly] = useState<"yes" | "maybe" | "no" | null>(null);
  const [payFor, setPayFor] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState(false);

  async function send() {
    setError(false);
    const res = await fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ shareToken, viewerId: viewerId(), weekly, payFor }) }).catch(() => null);
    if (res?.ok) setSent(true);
    else setError(true);
  }

  if (sent) return <div className="card mb-4 p-5 text-center font-bold text-ink">Thanks — that helps a lot.</div>;
  return (
    <div className="card mb-4 p-5">
      <p className="font-bold text-ink">Would you use cards like these every week?</p>
      <div className="mt-2 flex gap-2">
        {(["yes", "maybe", "no"] as const).map((w) => (
          <button key={w} onClick={() => setWeekly(w)} className={`chip ${weekly === w ? "!border-accent !bg-tint !text-accent-dark" : ""}`}>{w}</button>
        ))}
      </div>
      <p className="mt-4 font-bold text-ink">What would make this worth paying for?</p>
      <textarea value={payFor} onChange={(e) => setPayFor(e.target.value)} maxLength={1000} rows={3} className="mt-2 w-full rounded-xl border border-line p-3 text-sm outline-none focus:border-accent" />
      <button onClick={send} disabled={!weekly && !payFor.trim()} className="btn-primary mt-3">Send</button>
      {error && <p className="mt-2 text-sm text-bad">Couldn&apos;t send. Try again.</p>}
    </div>
  );
}
