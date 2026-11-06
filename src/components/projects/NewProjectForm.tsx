"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { viewerId } from "@/lib/viewer";

const PRIVATE = process.env.NEXT_PUBLIC_MC_PRIVATE === "1";

export default function NewProjectForm() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    viewerId(); // so this browser can list the project later
    try {
      const res = await fetch("/api/projects", { method: "POST", body: new FormData(e.currentTarget) });
      const j = await res.json().catch(() => ({ error: "The file may be too large. Paste the text instead." }));
      if (!res.ok) throw new Error(j.error ?? "Something went wrong");
      router.push(`/projects/${j.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong");
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card mt-6 space-y-4 p-5">
      <label className="block text-sm font-semibold text-ink">
        Client name
        <input name="clientName" required maxLength={120} placeholder="e.g. Circle" className="mt-1 w-full rounded-xl border border-line px-3 py-2 text-sm font-normal outline-none focus:border-accent/60" />
      </label>
      <label className="block text-sm font-semibold text-ink">
        Problem statement
        <textarea name="statement" rows={7} placeholder="Paste what the client sent…" className="mt-1 w-full rounded-xl border border-line px-3 py-2 text-sm font-normal outline-none focus:border-accent/60" />
      </label>
      <label className="block text-sm font-semibold text-ink">
        Or upload it (PDF or text, up to 4 MB)
        <input name="file" type="file" accept=".pdf,.txt,.md" className="mt-1 block w-full text-sm font-normal text-muted" />
      </label>
      {PRIVATE ? (
        <div className="rounded-xl bg-good-tint p-3 text-xs text-good">
          <b>Private mode.</b> This text stays on this computer: the AI and database both run here. Long statements take several minutes, and only the first 12,000 characters are read at once.
        </div>
      ) : (
      <div className="rounded-xl bg-tint-2 p-3 text-xs text-muted">
        <b className="text-ink">Don&apos;t add confidential or personal information.</b> There is no login, so anyone with a project&apos;s link can open it. The text also goes to Google&apos;s free Gemini AI, whose terms say not to submit such information: Google may use it to improve its products, and people may review it. Remove sensitive details, or get the client&apos;s OK first.
      </div>
      )}
      {error && <p className="text-sm text-bad">{error}</p>}
      <button type="submit" disabled={busy} className="btn-primary">{busy ? (PRIVATE ? "Reading it. This can take several minutes…" : "Reading it, up to a minute…") : "Create project"}</button>
    </form>
  );
}
