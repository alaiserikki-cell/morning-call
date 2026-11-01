"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { ChannelChoice } from "@/lib/youtube";
import { fmtNum } from "@/lib/format";

type Source = "auto" | "youtube" | "brand" | "website";
export type Example = { label: string; channelId?: string; thumbnail?: string | null };

const SOURCES: { value: Source; label: string; placeholder: string }[] = [
  { value: "auto", label: "Any", placeholder: "Brand name, YouTube link or website…" },
  { value: "youtube", label: "YouTube", placeholder: "youtube.com/@brand or @brand" },
  { value: "brand", label: "Brand name", placeholder: "e.g. Bombay Shaving Company" },
  { value: "website", label: "Website", placeholder: "e.g. brand.com" },
];

export default function SearchBox({ examples }: { examples: Example[] }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const inputRef = useRef<HTMLInputElement>(null);

  // "Analyze a brand" links to /#analyze: put the cursor in the search box, on load and on same-page clicks.
  useEffect(() => {
    const focusIfAsked = () => {
      if (window.location.hash === "#analyze") inputRef.current?.focus({ preventScroll: false });
    };
    // A repeat click on the same #analyze link doesn't change the hash, so catch the click too.
    const onClick = (e: MouseEvent) => {
      if ((e.target as HTMLElement).closest('a[href="/#analyze"]')) {
        setTimeout(() => {
          inputRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
          inputRef.current?.focus({ preventScroll: true });
        }, 50);
      }
    };
    focusIfAsked();
    window.addEventListener("hashchange", focusIfAsked);
    document.addEventListener("click", onClick);
    return () => {
      window.removeEventListener("hashchange", focusIfAsked);
      document.removeEventListener("click", onClick);
    };
  }, []);
  const [source, setSource] = useState<Source>("auto");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [choices, setChoices] = useState<ChannelChoice[] | null>(null);

  async function resolve(input: string, src: Source = source) {
    if (!input.trim()) return;
    setBusy(true);
    setError(null);
    setChoices(null);
    try {
      const res = await fetch("/api/resolve", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ q: input, source: src }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Something went wrong");
      if (j.kind === "channel") router.push(`/brand/${j.id}${j.site ? `?site=${encodeURIComponent(j.site)}` : ""}`);
      else if (j.kind === "website-only") router.push(`/brand/${j.id}`);
      else if (j.kind === "choices") {
        setChoices(j.channels);
        setBusy(false);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
      setBusy(false);
    }
  }

  const ph = SOURCES.find((s) => s.value === source)!.placeholder;

  return (
    <div className="mx-auto w-full max-w-2xl">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          resolve(q);
        }}
        className="flex items-center gap-2 rounded-full border border-line bg-white p-2 pl-2 shadow-soft focus-within:border-accent/60 focus-within:ring-4 focus-within:ring-tint"
      >
        <label className="sr-only" htmlFor="source">Source</label>
        <select
          id="source"
          value={source}
          onChange={(e) => setSource(e.target.value as Source)}
          className="h-10 shrink-0 cursor-pointer rounded-full bg-tint px-3 text-sm font-semibold text-accent-dark outline-none"
        >
          {SOURCES.map((s) => (
            <option key={s.value} value={s.value}>{s.label}</option>
          ))}
        </select>
        <input
          ref={inputRef}
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={ph}
          aria-label="Brand, YouTube link or website"
          className="min-w-0 flex-1 bg-transparent px-1 text-base outline-none placeholder:text-muted/70"
        />
        <button type="submit" disabled={busy || !q.trim()} className="btn-primary h-10 shrink-0 !px-5">
          {busy ? <Spinner /> : null}
          <span className="hidden sm:inline">{busy ? "Working" : "Analyze"}</span>
          {!busy && <span className="sm:hidden">Go</span>}
        </button>
      </form>

      {error && <p className="mt-3 text-center text-sm text-bad">{error}</p>}

      <details className="mx-auto mt-4 max-w-xl text-left text-sm">
        <summary className="cursor-pointer text-center text-xs font-semibold text-muted hover:text-ink">What works best?</summary>
        <ul className="mt-2 list-disc space-y-1 rounded-xl bg-tint-2 py-3 pl-8 pr-4 text-xs text-muted">
          <li><b className="text-ink">Best input:</b> the brand&apos;s YouTube @handle or channel link. A brand name is searched, and you pick from the top 3.</li>
          <li><b className="text-ink">Needs a YouTube channel with videos</b> (about 6 or more). Cards are built from what worked in them; a website alone isn&apos;t enough.</li>
          <li><b className="text-ink">Real products and prices</b> come from the brand&apos;s own online store (Shopify stores work best). Marketplaces like Amazon or Nykaa aren&apos;t read.</li>
          <li><b className="text-ink">If products are missing,</b> paste the store&apos;s website or a product link in the Brand kit on the results page.</li>
          <li>Some stores block automated reading; then cards say &ldquo;pick a product&rdquo;. Free limits can also mean &ldquo;Busy right now&rdquo;; try again in a minute.</li>
        </ul>
      </details>

      {choices && (
        <div className="mt-5 text-center">
          <p className="mb-1 text-sm text-muted">Which one is the brand? Pick the official channel (usually the one with the most subscribers).</p>
          <p className="mb-3 text-xs text-muted">Not in this list? Paste the brand&apos;s YouTube @handle or channel link instead, which always finds the exact channel.</p>
          <div className="flex flex-wrap justify-center gap-2">
            {choices.map((c) => (
              <button key={c.id} onClick={() => { setBusy(true); router.push(`/brand/${c.id}`); }} className="chip !py-1.5 !pl-1.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {c.thumbnail && <img src={c.thumbnail} alt="" referrerPolicy="no-referrer" className="h-7 w-7 rounded-full" />}
                <span>{c.title}</span>
                <span className="text-xs font-normal text-muted">{c.subscribers != null ? `${fmtNum(c.subscribers)} subs` : "subs hidden"}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {!choices && examples.length > 0 && (
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2 text-sm">
          <span className="text-muted">Try:</span>
          {examples.map((ex) =>
            ex.channelId ? (
              <button key={ex.label} onClick={() => { setBusy(true); router.push(`/brand/${ex.channelId}`); }} className="chip">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                {ex.thumbnail && <img src={ex.thumbnail} alt="" referrerPolicy="no-referrer" className="h-5 w-5 rounded-full" />}
                {ex.label}
              </button>
            ) : (
              <button key={ex.label} onClick={() => { setQ(ex.label); setSource("brand"); resolve(ex.label, "brand"); }} className="chip">
                {ex.label}
              </button>
            )
          )}
        </div>
      )}
    </div>
  );
}

function Spinner() {
  return <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white" />;
}
