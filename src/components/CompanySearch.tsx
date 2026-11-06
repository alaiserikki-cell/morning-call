"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import type { AppCandidate } from "@/lib/company/sources";

export default function CompanySearch() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [vs, setVs] = useState("");
  const [yt, setYt] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [apps, setApps] = useState<AppCandidate[] | null>(null);

  function go(id: string) {
    setBusy(true);
    const params = new URLSearchParams();
    if (vs.trim()) params.set("vs", vs.trim());
    if (yt.trim()) params.set("yt", yt.trim());
    const qs = params.toString();
    router.push(`/company/${encodeURIComponent(id)}${qs ? `?${qs}` : ""}`);
  }

  async function find(e: React.FormEvent) {
    e.preventDefault();
    if (!q.trim()) return;
    setBusy(true);
    setError(null);
    setApps(null);
    try {
      const res = await fetch("/api/company/find", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Something went wrong");
      if (j.kind === "app") return go(j.id);
      setApps(j.apps);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
    }
    setBusy(false);
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <form onSubmit={find} className="flex items-center gap-2 rounded-full border border-line bg-white p-2 pl-5 shadow-soft focus-within:border-accent/60 focus-within:ring-4 focus-within:ring-tint">
        <input
          autoFocus
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Company name or Play Store link…"
          aria-label="Company name or store link"
          className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted/70"
        />
        <button type="submit" disabled={busy || !q.trim()} className="btn-primary h-10 shrink-0 !px-5">{busy ? "Working" : "Find"}</button>
      </form>

      <div className="mt-4 grid gap-3 text-left sm:grid-cols-2">
        <label className="text-xs font-semibold text-muted">
          Compare with (optional, up to 3)
          <input value={vs} onChange={(e) => setVs(e.target.value)} placeholder="e.g. OLX, Cashify" className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm font-normal text-ink outline-none focus:border-accent/60" />
        </label>
        <label className="text-xs font-semibold text-muted">
          YouTube @handle (optional)
          <input value={yt} onChange={(e) => setYt(e.target.value)} placeholder="e.g. @justcircleit" className="mt-1 w-full rounded-xl border border-line bg-white px-3 py-2 text-sm font-normal text-ink outline-none focus:border-accent/60" />
        </label>
      </div>

      {error && <p className="mt-3 text-center text-sm text-bad">{error}</p>}

      {apps && (
        <div className="mt-6 text-left">
          <p className="mb-2 text-sm font-semibold text-ink">Which app is the company&apos;s?</p>
          <div className="grid gap-2">
            {apps.map((a) => (
              <button key={a.id} onClick={() => go(a.id)} disabled={busy} className="card flex items-center gap-3 p-3 text-left transition hover:border-accent disabled:opacity-50">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {a.icon && <img src={a.icon} alt="" referrerPolicy="no-referrer" className="h-10 w-10 rounded-lg" />}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{a.title}</span>
                  <span className="block truncate text-xs text-muted">{a.developer}</span>
                </span>
                <span className="text-xs font-medium text-muted">{a.store === "play" ? "Google Play" : "App Store"}</span>
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs text-muted">Not listed? Add what it does to the name, or paste its store link.</p>
        </div>
      )}

      <details className="mx-auto mt-5 max-w-xl text-left text-sm">
        <summary className="cursor-pointer text-center text-xs font-semibold text-muted hover:text-ink">What this covers, and when it won&apos;t work</summary>
        <ul className="mt-2 list-disc space-y-1 rounded-xl bg-tint-2 py-3 pl-8 pr-4 text-xs text-muted">
          <li><b className="text-ink">Needs an app</b> on Google Play or the App Store in India, with at least 10 written reviews. A company with no app won&apos;t work yet.</li>
          <li><b className="text-ink">Reads:</b> store ratings and reviews, YouTube, the company&apos;s public sitemap and news headlines.</li>
          <li><b className="text-ink">Doesn&apos;t read:</b> Instagram, LinkedIn, X, Reddit or Google Trends. They block automated reading or have no free official route, so the report links to them for a manual check.</li>
          <li><b className="text-ink">Best for</b> consumer apps and marketplaces. Complaint themes use keyword rules, so check a sample before quoting them.</li>
          <li>A report takes up to a minute. If the AI writer is busy, you still get the numbers, with simpler hypotheses.</li>
        </ul>
      </details>
    </div>
  );
}
