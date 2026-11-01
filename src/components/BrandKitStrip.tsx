"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { BrandKit } from "@/lib/brandkit";
import { fmtPrice } from "@/lib/format";

const SOURCE_LABEL: Record<string, string> = {
  "products.json": "store catalog",
  sitemap: "store sitemap",
  "json-ld": "product pages",
};


export default function BrandKitStrip({ kit, brandId, brandName, readOnly = false }: { kit: BrandKit | null; brandId: string; brandName: string; readOnly?: boolean }) {
  const router = useRouter();
  const [state, setState] = useState(kit);
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showPaste, setShowPaste] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const colorTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const active = (state?.products ?? []).filter((p) => !p.removed);
  const removed = (state?.products ?? []).filter((p) => p.removed);
  const priced = active.filter((p) => p.price != null).length;

  async function patch(body: object) {
    if (!brandId || readOnly) return;
    const res = await fetch("/api/brandkit", { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify({ brandId, ...body }) });
    if (res.ok) setState(await res.json());
  }

  function changeColor(i: number, value: string) {
    if (!state) return;
    const colors = state.colors.map((c, j) => (j === i ? value : c));
    setState({ ...state, colors, colorSource: "edited" });
    if (colorTimer.current) clearTimeout(colorTimer.current);
    colorTimer.current = setTimeout(() => patch({ colors }), 500);
  }

  async function reread(e: React.FormEvent) {
    e.preventDefault();
    if (!brandId || !url.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/brandkit", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ brandId, url }) });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error ?? "Couldn't read that link");
      setState(j);
      setShowPaste(false);
      setUrl("");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Couldn't read that link");
    } finally {
      setBusy(false);
    }
  }

  const pasteForm = (
    <form onSubmit={reread} className="flex flex-col gap-2 sm:flex-row">
      <input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="Paste your website or a product link" className="min-w-0 flex-1 rounded-full border border-line px-4 py-2 text-sm outline-none focus:border-accent" />
      <button disabled={busy || !url.trim()} className="btn-primary">{busy ? "Reading…" : "Read it"}</button>
    </form>
  );

  return (
    <section className="card mt-6 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-sm font-bold uppercase tracking-wider text-muted">Brand kit</h2>
        {!readOnly && active.length > 0 && (
          <button onClick={() => setShowPaste((v) => !v)} className="text-xs font-semibold text-accent hover:underline">
            {showPaste ? "Cancel" : "Use a different website or product link"}
          </button>
        )}
      </div>

      <div className="mt-4 flex flex-col gap-5 md:flex-row md:items-start">
        {/* Logo + colors */}
        <div className="flex shrink-0 items-center gap-4">
          {state?.logoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={state.logoUrl} alt={`${brandName} logo`} referrerPolicy="no-referrer" className={`h-14 w-14 rounded-xl border border-line object-contain p-1 ${state.notes.logoLight ? "bg-ink" : "bg-white"}`} />
          ) : (
            <div className="flex h-14 w-14 items-center justify-center rounded-xl border border-line bg-tint text-xl font-extrabold text-accent-dark">{brandName.slice(0, 1)}</div>
          )}
          <div>
            <div className="flex gap-1.5">
              {(state?.colors ?? []).map((c, i) => (
                <label key={i} title={`${c} — click to change`} className="relative h-8 w-8 cursor-pointer overflow-hidden rounded-lg border border-line" style={{ background: c }}>
                  <input type="color" value={c} onChange={(e) => changeColor(i, e.target.value)} className="absolute inset-0 cursor-pointer opacity-0" disabled={readOnly} />
                </label>
              ))}
            </div>
            <p className="mt-1 text-[11px] text-muted">
              {state?.logoSource === "youtube" ? "Logo from YouTube" : state?.logoSource === "website" ? "Logo from website" : "No logo found"} ·{" "}
              {state?.colorSource === "website" ? "colors from website" : state?.colorSource === "logo" ? "colors from logo" : state?.colorSource === "edited" ? "colors edited" : "default colors"}
            </p>
          </div>
        </div>

        {/* Products */}
        <div className="min-w-0 flex-1">
          {active.length > 0 ? (
            <>
              <div className="flex flex-wrap gap-2">
                {(showAll ? active : active.slice(0, 6)).map((p) => (
                  <span key={p.id ?? p.name} className="inline-flex max-w-full items-center gap-2 rounded-full border border-line bg-white py-1 pl-1 pr-2 text-xs">
                    {p.imageUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={p.imageUrl} alt="" referrerPolicy="no-referrer" className="h-6 w-6 shrink-0 rounded-full bg-tint-2 object-cover" />
                    ) : (
                      <span className="h-6 w-6 shrink-0 rounded-full bg-tint-2" />
                    )}
                    {p.url ? (
                      <a href={p.url} target="_blank" rel="noreferrer" className="truncate font-semibold text-ink hover:text-accent">{p.name}</a>
                    ) : (
                      <span className="truncate font-semibold text-ink">{p.name}</span>
                    )}
                    {fmtPrice(p.price, p.currency) && <span className="shrink-0 text-muted">{fmtPrice(p.price, p.currency)}</span>}
                    {p.id != null && !readOnly && (
                      <button onClick={() => patch({ product: { id: p.id, removed: true } })} aria-label={`Remove ${p.name}`} className="shrink-0 rounded-full px-1 text-muted hover:bg-bad-tint hover:text-bad">×</button>
                    )}
                  </span>
                ))}
                {active.length > 6 && (
                  <button onClick={() => setShowAll((v) => !v)} className="rounded-full border border-dashed border-line px-3 py-1 text-xs font-semibold text-muted hover:border-accent hover:text-accent">
                    {showAll ? "Show fewer" : `+${active.length - 6} more`}
                  </button>
                )}
              </div>
              <p className="mt-2 text-[11px] text-muted">
                {active.length} product{active.length === 1 ? "" : "s"} from the {SOURCE_LABEL[state?.productSource ?? ""] ?? "website"}
                {state?.website ? ` (${new URL(state.website).hostname})` : ""} · {priced ? `${priced} with prices` : "prices not available"}
                {state?.notes.rateLimited ? " · the site limited automated reading" : ""}
                {removed.length > 0 && (
                  <>
                    {" · "}
                    {removed.map((p, i) => (
                      <button key={p.id} onClick={() => patch({ product: { id: p.id, removed: false } })} className="underline hover:text-accent">
                        {i === 0 ? "restore " : ""}
                        {p.name}
                        {i < removed.length - 1 ? ", " : ""}
                      </button>
                    ))}
                  </>
                )}
              </p>
            </>
          ) : (
            <div>
              <p className="mb-2 text-sm text-muted">
                No products found{state?.website ? ` on ${new URL(state.website).hostname}` : ""}
                {state?.notes.rateLimited ? " (the site limited automated reading)" : ""}. Ideas will say &ldquo;pick a product&rdquo; until you add a link.
              </p>
              {!readOnly && pasteForm}
            </div>
          )}
          {showPaste && active.length > 0 && <div className="mt-3">{pasteForm}</div>}
          {error && <p className="mt-2 text-xs text-bad">{error}</p>}
        </div>
      </div>
    </section>
  );
}
