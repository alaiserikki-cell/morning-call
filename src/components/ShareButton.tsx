"use client";

import { useState } from "react";

/** Makes a /f/ link for the latest batch and copies it. */
export default function ShareButton({ brandId }: { brandId: string }) {
  const [url, setUrl] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  async function share() {
    setBusy(true);
    setErr(null);
    try {
      const res = await fetch("/api/share", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brandId }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error);
      setUrl(j.url);
      await navigator.clipboard.writeText(j.url).catch(() => {});
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Couldn't make a link");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button onClick={share} disabled={busy} className="btn-ghost">{busy ? "Making link…" : "Share this feed"}</button>
      {url && (
        <span className="text-xs text-muted">
          Copied: <a href={url} target="_blank" rel="noreferrer" className="font-semibold text-accent underline">{url.replace(/^https?:\/\//, "")}</a>
        </span>
      )}
      {err && <span className="text-xs text-bad">{err}</span>}
    </div>
  );
}
