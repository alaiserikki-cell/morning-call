// What a brand team's actions say about the cards they want. All computed in code from card_events.
import { eq, inArray } from "drizzle-orm";
import { db, schema } from "@/db";
import type { CardType } from "./cards";
import { IMPROVE_CHIPS, type ImproveChip } from "./card-constants";

export const MIN_ACTIONS_TO_LEARN = 3;
const TYPES: CardType[] = ["reel_idea", "static_ad", "product_photo", "title_fix"];
const PLURAL: Record<CardType, string> = { reel_idea: "reel ideas", static_ad: "static ads", product_photo: "product photos", title_fix: "title fixes" };
const SINGULAR: Record<CardType, string> = { reel_idea: "reel idea", static_ad: "static ad", product_photo: "product photo", title_fix: "title fix" };

type TypeStats = { approved: number; skipped: number; decided: number };

export type Prefs = {
  actions: number;
  byType: Record<CardType, TypeStats>;
  skipReasons: [string, number][];
  chips: [ImproveChip, number][];
  productsApproved: string[];
  productsSkipped: string[];
};

export type LearnedItem =
  | { kind: "none-of"; type: CardType; skipped: number; decided: number }
  | { kind: "more-of"; type: CardType; approved: number; decided: number; count: number }
  | { kind: "chip"; chip: ImproveChip; times: number }
  | { kind: "avoid-product"; product: string; skipped: number }
  | { kind: "reason"; reason: string; times: number };

export type BatchPlan = {
  mix: Record<CardType, number>;
  defaultChips: ImproveChip[];
  avoidProducts: string[];
  preferProducts: string[];
  learned: LearnedItem[];
};

const tally = <T extends string>(xs: T[]) => {
  const m = new Map<T, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
};

export async function computePrefs(brandId: string): Promise<Prefs> {
  const byType = Object.fromEntries(TYPES.map((t) => [t, { approved: 0, skipped: 0, decided: 0 }])) as Record<CardType, TypeStats>;
  const empty: Prefs = { actions: 0, byType, skipReasons: [], chips: [], productsApproved: [], productsSkipped: [] };
  if (!db) return empty;
  const events = await db.select().from(schema.cardEvents).where(eq(schema.cardEvents.brandId, brandId));
  if (!events.length) return empty;

  const cardIds = [...new Set(events.map((e) => e.cardId).filter((x): x is string => !!x))];
  const cards = cardIds.length ? await db.select({ id: schema.cards.id, content: schema.cards.content }).from(schema.cards).where(inArray(schema.cards.id, cardIds)) : [];
  const productOf = new Map(cards.map((c) => [c.id, ((c.content as { product?: string | null }).product ?? null) as string | null]));

  const approvedP: string[] = [];
  const skippedP: string[] = [];
  const chips: ImproveChip[] = [];
  const reasons: string[] = [];
  for (const e of events) {
    const t = byType[e.cardType as CardType];
    const product = e.cardId ? productOf.get(e.cardId) : null;
    if (e.action === "approve" && t) {
      t.approved++;
      t.decided++;
      if (product) approvedP.push(product);
    } else if (e.action === "skip" && t) {
      t.skipped++;
      t.decided++;
      if (product) skippedP.push(product);
      if (e.reason) reasons.push(e.reason);
    } else if (e.action === "improve") {
      for (const c of (e.chips as string[] | null) ?? []) if ((IMPROVE_CHIPS as readonly string[]).includes(c)) chips.push(c as ImproveChip);
    }
  }
  return {
    actions: events.length,
    byType,
    skipReasons: tally(reasons),
    chips: tally(chips),
    productsApproved: [...new Set(approvedP)],
    productsSkipped: [...new Set(skippedP)],
  };
}

/**
 * The next batch's mix and style, decided in code:
 * - a type skipped every time (2+ decisions, or 1 for one-card types) gets none
 * - a type approved 2 out of 3 times or more (2+ decisions) gets one more
 * - improve chips used twice or more become defaults
 * - products only ever skipped are left out
 */
export function planBatch(p: Prefs, titleFixPossible: boolean): BatchPlan {
  const base: Record<CardType, number> = { reel_idea: titleFixPossible ? 2 : 3, static_ad: 2, product_photo: 1, title_fix: titleFixPossible ? 1 : 0 };
  const cap: Record<CardType, number> = { reel_idea: 3, static_ad: 3, product_photo: 2, title_fix: titleFixPossible ? 1 : 0 };
  const mix = { ...base };
  const learned: LearnedItem[] = [];
  const rate = (t: CardType) => (p.byType[t].decided ? p.byType[t].approved / p.byType[t].decided : 0.5);

  for (const t of TYPES) {
    const s = p.byType[t];
    const enough = s.decided >= (base[t] <= 1 ? 1 : 2);
    if (enough && s.approved === 0 && s.skipped === s.decided && base[t] > 0) {
      mix[t] = 0;
      learned.push({ kind: "none-of", type: t, skipped: s.skipped, decided: s.decided });
    } else if (s.decided >= 2 && rate(t) >= 2 / 3) {
      mix[t] = Math.min(cap[t], base[t] + 1);
    }
  }
  // Back to exactly 6: trim the least-approved types first, then top up the most-approved.
  const open = (t: CardType) => !learned.some((l) => l.kind === "none-of" && l.type === t);
  let total = TYPES.reduce((s, t) => s + mix[t], 0);
  while (total > 6) {
    const t = TYPES.filter((x) => mix[x] > 1).sort((a, b) => rate(a) - rate(b))[0] ?? TYPES.filter((x) => mix[x] > 0).sort((a, b) => rate(a) - rate(b))[0];
    mix[t]--;
    total--;
  }
  while (total < 6) {
    const t = TYPES.filter((x) => open(x) && mix[x] < cap[x]).sort((a, b) => rate(b) - rate(a))[0];
    if (!t) break;
    mix[t]++;
    total++;
  }
  for (const t of TYPES) {
    const s = p.byType[t];
    if (mix[t] > base[t] && s.decided) learned.push({ kind: "more-of", type: t, approved: s.approved, decided: s.decided, count: mix[t] });
  }

  const defaultChips = p.chips.filter(([c, n]) => n >= 2 && c !== "other product").map(([c]) => c);
  for (const c of defaultChips) learned.push({ kind: "chip", chip: c, times: p.chips.find(([x]) => x === c)![1] });

  const avoidProducts = p.productsSkipped.filter((x) => !p.productsApproved.includes(x));
  for (const product of avoidProducts.slice(0, 2)) learned.push({ kind: "avoid-product", product, skipped: 1 });
  if (!learned.length && p.skipReasons[0]) learned.push({ kind: "reason", reason: p.skipReasons[0][0], times: p.skipReasons[0][1] });

  return { mix, defaultChips, avoidProducts, preferProducts: p.productsApproved, learned };
}

/** One or two plain sentences, built only from the counted numbers. */
export function learnedSentences(items: LearnedItem[], when: "this" | "next"): string[] {
  const has = when === "this" ? "this batch has" : "your next 6 will have";
  const out = items.map((l) => {
    switch (l.kind) {
      case "none-of":
        return `You skipped ${l.skipped} of ${l.decided} ${l.decided === 1 ? SINGULAR[l.type] : PLURAL[l.type]}, so ${has} none.`;
      case "more-of":
        return `You approved ${l.approved} of ${l.decided} ${PLURAL[l.type]}, so ${has} ${l.count}.`;
      case "chip":
        return `You asked for "${l.chip}" ${l.times} times, so new cards start that way.`;
      case "avoid-product":
        return `You skipped cards with ${l.product}, so it's left out.`;
      case "reason":
        return `Your most common skip reason so far is "${l.reason}" (${l.times}).`;
    }
  });
  return out.slice(0, 2);
}

/** Style instructions for the prompt; numbers are not repeated to the LLM. */
export function planForPrompt(plan: BatchPlan, chipRules: Record<ImproveChip, string>) {
  const lines: string[] = [];
  for (const c of plan.defaultChips) lines.push(`- This team keeps asking for "${c}": ${chipRules[c]}`);
  if (plan.preferProducts.length) lines.push(`- The team approved cards featuring: ${plan.preferProducts.join(", ")}.`);
  return lines.join("\n");
}
