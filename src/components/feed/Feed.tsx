"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { AdContent, Card, CardContent, Confidence, Effort } from "@/lib/cards";
import { cardText } from "@/lib/card-text";
import { IMPROVE_CHIPS, SKIP_REASONS, type ImproveChip, type SkipReason } from "@/lib/card-constants";
import { CardBody, TYPE_LABEL, WhyThisCard, confidenceStyle, productOf } from "./CardBody";
import { AdArtboard, downloadPng, pngName, type AdSize } from "./AdCreative";
import type { FeedContext } from "./types";
import { viewerId } from "@/lib/viewer";

type Panel = "improve" | "remix" | "skip" | null;
type RemixOption = { versionId: number; content: CardContent; confidence: Confidence; effort: Effort };


async function post<T>(url: string, body: object): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? "Something went wrong");
  return j as T;
}

/** card_events writes must not be lost: retried with backoff before giving up. */
async function postEvent(body: object) {
  for (let i = 0; i < 4; i++) {
    try {
      return await post("/api/card-events", body);
    } catch (e) {
      if (i === 3) throw e;
      await new Promise((r) => setTimeout(r, 500 * 2 ** i));
    }
  }
}

export default function Feed({
  initialCards,
  initialLearned = [],
  ctx,
  shared = false,
  endSlot,
}: {
  initialCards: Card[] | null;
  initialLearned?: string[];
  ctx: FeedContext;
  shared?: boolean; // a /f/ link: no new batches, only Improve/Remix call the LLM
  endSlot?: React.ReactNode; // shown once every card is decided
}) {
  const [learned, setLearned] = useState<string[]>(initialLearned);
  const [nextBusy, setNextBusy] = useState(false);
  const [nextError, setNextError] = useState<string | null>(null);
  const feedTop = useRef<HTMLDivElement>(null);
  const [cards, setCards] = useState<Card[]>(initialCards ?? []);
  const [loading, setLoading] = useState(!initialCards?.length);
  const [error, setError] = useState<string | null>(null);
  const [focusId, setFocusId] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [cardError, setCardError] = useState<string | null>(null);
  const [chips, setChips] = useState<ImproveChip[]>([]);
  const [note, setNote] = useState("");
  const [remix, setRemix] = useState<{ cardId: string; options: RemixOption[] } | null>(null);
  const shownAt = useRef<Record<string, number>>({});
  const cardRefs = useRef<Record<string, HTMLElement | null>>({});

  const generate = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const j = await post<{ cards: Card[] }>("/api/cards", { brandId: ctx.brandId });
      setCards(j.cards);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't write cards");
    } finally {
      setLoading(false);
    }
  }, [ctx.brandId]);

  useEffect(() => {
    if (!initialCards?.length) generate();
  }, [initialCards, generate]);

  const pending = cards.filter((c) => c.status === "pending");
  const focused = cards.find((c) => c.id === focusId) ?? pending[0] ?? null;

  // Start the decision clock when a card comes into focus.
  useEffect(() => {
    if (focused && !shownAt.current[focused.id]) shownAt.current[focused.id] = Date.now();
  }, [focused]);

  const seconds = (id: string) => Math.round((Date.now() - (shownAt.current[id] ?? Date.now())) / 1000);
  const replace = (c: Card) => setCards((cs) => cs.map((x) => (x.id === c.id ? c : x)));

  function focus(id: string | null) {
    setFocusId(id);
    setPanel(null);
    setCardError(null);
    setChips([]);
    setNote("");
    setRemix(null);
    if (id) cardRefs.current[id]?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }

  function next(afterId: string) {
    const rest = cards.filter((c) => c.id !== afterId && c.status === "pending");
    const idx = cards.findIndex((c) => c.id === afterId);
    const after = rest.find((c) => cards.indexOf(c) > idx) ?? rest[0] ?? null;
    focus(after?.id ?? null);
  }

  // After each action, refresh what the next batch would change (computed on the server, no LLM call).
  const refreshLearned = useCallback(async () => {
    const res = await fetch(`/api/prefs?brandId=${encodeURIComponent(ctx.brandId)}`).catch(() => null);
    const j = res?.ok ? await res.json() : null;
    if (j?.learned?.length) setLearned(j.learned);
  }, [ctx.brandId]);

  async function getNext() {
    setNextBusy(true);
    setNextError(null);
    try {
      const j = await post<{ cards: Card[]; learned: string[] }>("/api/cards/next", { brandId: ctx.brandId });
      setCards(j.cards);
      setLearned(j.learned);
      shownAt.current = {};
      focus(null);
      feedTop.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    } catch (e) {
      setNextError(e instanceof Error ? e.message : "Couldn't write the next cards");
    } finally {
      setNextBusy(false);
    }
  }

  async function decide(card: Card, action: "approve" | "skip", reason: SkipReason | null = null) {
    const before = card.status;
    replace({ ...card, status: action === "approve" ? "approved" : "skipped" });
    next(card.id);
    try {
      await postEvent({ cardId: card.id, action, reason, secondsToDecide: seconds(card.id), viewerId: viewerId(), shareToken: ctx.shareToken ?? null });
      if (!shared) refreshLearned();
    } catch {
      replace({ ...card, status: before });
      setFocusId(card.id);
      setCardError("Couldn't save that. Check your connection and try again.");
    }
  }

  async function improve(card: Card) {
    setBusy(card.id);
    setCardError(null);
    try {
      const j = await post<{ card: Card }>(`/api/cards/${card.id}/improve`, { chips, note, secondsToDecide: seconds(card.id), viewerId: viewerId(), shareToken: ctx.shareToken ?? null });
      replace(j.card);
      if (!shared) refreshLearned();
      setPanel(null);
      setChips([]);
      setNote("");
    } catch (e) {
      setCardError(e instanceof Error ? e.message : "Couldn't improve");
    } finally {
      setBusy(null);
    }
  }

  async function startRemix(card: Card) {
    setPanel("remix");
    setBusy(card.id);
    setCardError(null);
    try {
      const j = await post<{ options: RemixOption[] }>(`/api/cards/${card.id}/remix`, {});
      setRemix({ cardId: card.id, options: j.options });
    } catch (e) {
      setCardError(e instanceof Error ? e.message : "Couldn't remix");
      setPanel(null);
    } finally {
      setBusy(null);
    }
  }

  async function pick(card: Card, versionId: number) {
    setBusy(card.id);
    try {
      const j = await post<{ card: Card }>(`/api/cards/${card.id}/pick`, { versionId, secondsToDecide: seconds(card.id), viewerId: viewerId(), shareToken: ctx.shareToken ?? null });
      replace(j.card);
      if (!shared) refreshLearned();
      setRemix(null);
      setPanel(null);
    } catch (e) {
      setCardError(e instanceof Error ? e.message : "Couldn't pick");
    } finally {
      setBusy(null);
    }
  }

  // Keyboard: A approve, I improve, R remix, S skip (ignored while typing).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement;
      if (!focused || e.metaKey || e.ctrlKey || e.altKey || /input|textarea|select/i.test(t.tagName) || busy) return;
      const k = e.key.toLowerCase();
      if (k === "a") decide(focused, "approve");
      else if (k === "i") setPanel((p) => (p === "improve" ? null : "improve"));
      else if (k === "r" && panel !== "remix") startRemix(focused);
      else if (k === "s") setPanel((p) => (p === "skip" ? null : "skip"));
      else return;
      e.preventDefault();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (loading) {
    return (
      <div>
        <p className="mb-3 text-sm font-semibold text-muted">Writing your 6 cards from your channel and products…</p>
        <div className="grid gap-4">
          {[0, 1].map((i) => (
            <div key={i} className="card space-y-3 p-5">
              <div className="skeleton h-5 w-40" />
              <div className="skeleton h-32 w-full" />
              <div className="skeleton h-4 w-2/3" />
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (error) {
    return (
      <div className="card p-6 text-center">
        <p className="text-sm text-ink">{error}</p>
        <button onClick={generate} className="btn-primary mt-3">Try again</button>
      </div>
    );
  }

  const approved = cards.filter((c) => c.status === "approved");
  const done = cards.length - pending.length;

  return (
    <div ref={feedTop} className="scroll-mt-24">
      {learned.length > 0 && (
        <div className="mb-4 rounded-2xl border border-accent/20 bg-tint-2 px-4 py-3">
          <p className="text-xs font-bold uppercase tracking-wider text-accent">What your feed learned</p>
          {learned.map((s) => (
            <p key={s} className="mt-1 text-sm text-ink">{s}</p>
          ))}
        </div>
      )}

      {/* Header + progress */}
      <div className="sticky top-16 z-10 -mx-4 mb-4 flex items-center justify-between gap-3 bg-white/90 px-4 py-2 backdrop-blur sm:mx-0 sm:rounded-full sm:border sm:border-line sm:px-5">
        <p className="text-sm font-bold text-ink">
          {cards.length} cards · about 2 minutes
          {cards.length < 6 && <span className="ml-1 font-normal text-muted">(only {cards.length} of 6 passed our checks)</span>}
          <span className="ml-2 font-normal text-muted">{done ? `${done} done` : "A approve · I improve · R remix · S skip"}</span>
        </p>
        <div className="flex gap-1.5" aria-label="Progress">
          {cards.map((c) => (
            <button
              key={c.id}
              onClick={() => focus(c.id)}
              aria-label={`${TYPE_LABEL[c.type]}: ${c.status}`}
              className={`h-2.5 w-2.5 rounded-full transition ${c.status === "approved" ? "bg-good" : c.status === "skipped" ? "bg-muted/40" : "bg-tint ring-1 ring-accent/40"} ${focused?.id === c.id ? "scale-150 ring-2 ring-accent" : ""}`}
            />
          ))}
        </div>
      </div>

      {!pending.length && endSlot}
      {!pending.length && !endSlot && (
        <div className="card mb-4 p-5 text-center">
          <p className="font-bold text-ink">All {cards.length} cards decided.</p>
          <p className="text-sm text-muted">{approved.length} approved. Your approved cards are in the tray below.</p>
        </div>
      )}

      {/* Cards: one in focus on mobile, a stack on desktop */}
      <div className="grid gap-4">
        {cards.map((card) => {
          const isFocus = focused?.id === card.id;
          const c = card.content as CardContent & { name: string };
          return (
            <article
              key={card.id}
              ref={(el) => {
                cardRefs.current[card.id] = el;
              }}
              onClick={() => !isFocus && focus(card.id)}
              className={`card scroll-mt-32 p-4 transition sm:p-5 ${isFocus ? "ring-2 ring-accent/50" : "md:opacity-90 md:hover:opacity-100"} ${isFocus ? "" : "hidden md:block"} ${card.status !== "pending" ? "md:opacity-60" : ""}`}
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded-full bg-tint px-2.5 py-0.5 text-xs font-bold text-accent-dark">{TYPE_LABEL[card.type]}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-bold ${confidenceStyle(card.confidence)}`}>{card.confidence}</span>
                <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-semibold text-muted">{card.effort}</span>
                {card.tags.includes("single-hit") && <span className="rounded-full bg-[#fff4e0] px-2.5 py-0.5 text-xs font-bold text-[#8a5a00]">single-hit</span>}
                {card.version > 1 && <span className="text-xs text-muted">v{card.version}</span>}
                {card.status !== "pending" && <span className={`ml-auto text-xs font-bold ${card.status === "approved" ? "text-good" : "text-muted"}`}>{card.status === "approved" ? "✓ Approved" : "Skipped"}</span>}
              </div>
              <h3 className="mt-2 text-lg font-extrabold leading-snug text-ink">{c.name}</h3>

              <div className="mt-3">
                <CardBody type={card.type} content={card.content} ctx={ctx} />
              </div>
              <div className="mt-3">
                <WhyThisCard card={card} ctx={ctx} />
              </div>

              {/* Actions */}
              {isFocus && card.status === "pending" && (
                <div className="mt-4 border-t border-line pt-4" onClick={(e) => e.stopPropagation()}>
                  {cardError && <p className="mb-2 text-sm text-bad">{cardError}</p>}
                  <div className="grid grid-cols-4 gap-2">
                    <button onClick={() => decide(card, "approve")} disabled={!!busy} className="btn-primary !px-2">Approve <kbd className="ml-1 hidden text-[10px] opacity-70 sm:inline">A</kbd></button>
                    <button onClick={() => setPanel(panel === "improve" ? null : "improve")} disabled={!!busy} className={`btn-ghost !px-2 ${panel === "improve" ? "!border-accent text-accent" : ""}`}>Improve <kbd className="ml-1 hidden text-[10px] opacity-60 sm:inline">I</kbd></button>
                    <button onClick={() => startRemix(card)} disabled={!!busy} className={`btn-ghost !px-2 ${panel === "remix" ? "!border-accent text-accent" : ""}`}>Remix <kbd className="ml-1 hidden text-[10px] opacity-60 sm:inline">R</kbd></button>
                    <button onClick={() => setPanel(panel === "skip" ? null : "skip")} disabled={!!busy} className={`btn-ghost !px-2 ${panel === "skip" ? "!border-accent text-accent" : ""}`}>Skip <kbd className="ml-1 hidden text-[10px] opacity-60 sm:inline">S</kbd></button>
                  </div>

                  {panel === "improve" && (
                    <div className="mt-3 rounded-xl bg-tint-2 p-3">
                      <div className="flex flex-wrap gap-1.5">
                        {IMPROVE_CHIPS.map((chip) => (
                          <button key={chip} onClick={() => setChips((cs) => (cs.includes(chip) ? cs.filter((x) => x !== chip) : [...cs, chip]))} className={`chip !px-2.5 !py-1 !text-xs ${chips.includes(chip) ? "!border-accent !bg-tint !text-accent-dark" : ""}`}>
                            {chip}
                          </button>
                        ))}
                      </div>
                      <div className="mt-2 flex gap-2">
                        <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} placeholder="Or say what to change" className="min-w-0 flex-1 rounded-full border border-line bg-white px-3 py-2 text-sm outline-none focus:border-accent" />
                        <button onClick={() => improve(card)} disabled={busy === card.id || (!chips.length && !note.trim())} className="btn-primary">{busy === card.id ? "Rewriting…" : "Rewrite"}</button>
                      </div>
                    </div>
                  )}

                  {panel === "skip" && (
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {SKIP_REASONS.map((r) => (
                        <button key={r} onClick={() => decide(card, "skip", r)} className="chip !px-2.5 !py-1 !text-xs">{r}</button>
                      ))}
                      <button onClick={() => decide(card, "skip")} className="chip !px-2.5 !py-1 !text-xs !text-muted">just skip</button>
                    </div>
                  )}

                  {panel === "remix" && (
                    <div className="mt-3">
                      {busy === card.id && !remix && <p className="text-sm text-muted">Writing 3 other takes…</p>}
                      {remix?.cardId === card.id && (
                        <div className="grid gap-3 lg:grid-cols-3">
                          {remix.options.map((o) => (
                            <div key={o.versionId} className="flex flex-col rounded-xl border border-line p-3">
                              <div className="mb-2 flex flex-wrap gap-1.5">
                                <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${confidenceStyle(o.confidence)}`}>{o.confidence}</span>
                                <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold text-muted">{o.effort}</span>
                              </div>
                              <p className="mb-2 font-bold text-ink">{(o.content as { name: string }).name}</p>
                              <div className="flex-1 text-sm">
                                <CardBody type={card.type} content={o.content} ctx={ctx} />
                              </div>
                              <button onClick={() => pick(card, o.versionId)} disabled={busy === card.id} className="btn-primary mt-3">Pick this one</button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </div>

      {!shared && (
        <div className="mt-6 flex flex-col items-center gap-2">
          <button onClick={getNext} disabled={nextBusy} className="btn-primary !px-6 !py-3">
            {nextBusy ? "Writing your next 6…" : "Get the next 6"}
          </button>
          <p className="text-xs text-muted">Built from what you approved, improved and skipped.</p>
          {nextError && <p className="text-sm text-bad">{nextError}</p>}
        </div>
      )}

      <ApprovedTray cards={approved} ctx={ctx} />
    </div>
  );
}

function ApprovedTray({ cards, ctx }: { cards: Card[]; ctx: FeedContext }) {
  const [copied, setCopied] = useState(false);
  const [saving, setSaving] = useState(false);
  const refs = useRef<Record<string, HTMLDivElement | null>>({});
  if (!cards.length) return null;
  const ads = cards.filter((c) => c.type === "static_ad" && productOf(c.content, ctx)?.imageUrl);

  async function copyAll() {
    await navigator.clipboard.writeText(cards.map((c) => cardText(c.type, c.content)).join("\n\n---\n\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  async function downloadAll() {
    setSaving(true);
    try {
      for (const c of ads)
        for (const size of ["square", "story"] as AdSize[]) {
          const node = refs.current[`${c.id}-${size}`];
          if (node) await downloadPng(node, size, pngName(ctx.brandName, c.content as AdContent, size));
        }
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="card mt-8 p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-extrabold text-ink">Approved · {cards.length}</h3>
        <div className="flex gap-2">
          <button onClick={copyAll} className="btn-ghost">{copied ? "Copied" : "Copy all text"}</button>
          {ads.length > 0 && <button onClick={downloadAll} disabled={saving} className="btn-primary">{saving ? "Making PNGs…" : `Download all PNGs (${ads.length * 2})`}</button>}
        </div>
      </div>
      <ul className="mt-3 divide-y divide-line">
        {cards.map((c) => (
          <li key={c.id} className="flex items-center gap-3 py-2 text-sm">
            <span className="rounded-full bg-tint px-2 py-0.5 text-[11px] font-bold text-accent-dark">{TYPE_LABEL[c.type]}</span>
            <span className="truncate font-semibold text-ink">{(c.content as { name: string }).name}</span>
          </li>
        ))}
      </ul>
      {/* Off-screen artboards used only for the PNG export */}
      <div aria-hidden className="pointer-events-none fixed -left-[10000px] top-0">
        {ads.map((c) =>
          (["square", "story"] as AdSize[]).map((size) => (
            <AdArtboard
              key={`${c.id}-${size}`}
              ref={(el) => {
                refs.current[`${c.id}-${size}`] = el;
              }}
              ad={c.content as AdContent}
              product={productOf(c.content, ctx)}
              kit={ctx.kit}
              brandName={ctx.brandName}
              size={size}
            />
          )),
        )}
      </div>
    </section>
  );
}
