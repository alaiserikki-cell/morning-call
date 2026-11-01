import { randomUUID } from "node:crypto";
import { and, asc, desc, eq, gt } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import { complete } from "./llm-provider";
import { allowedNumbers, maxWords, numbersAllowed, safeJson, scrubNumbers, unban } from "./llm-utils";
import { patternName } from "./llm";
import { eligibleTitleFeatures, outlierIds, titleFeatureDefs, type FeatureCompare, type VideoStat } from "./stats";
import { activeProducts, loadKit, type KitProduct } from "./brandkit";
import { getAnalysis, type Analysis } from "./analyze";
import { planForPrompt, type BatchPlan } from "./prefs";
export { cardText } from "./card-text";
import { type ImproveChip } from "./card-constants";
export { IMPROVE_CHIPS, type ImproveChip } from "./card-constants";

// ---------- Types ----------

export type CardType = "reel_idea" | "static_ad" | "product_photo" | "title_fix";
export type Confidence = "backed by your data" | "partly backed" | "new bet";
export type Effort = "10 min" | "1 hour" | "shoot day";

export type ReelContent = { name: string; format: "short" | "long-form"; hook_text: string; first_line: string; beats: { label: string; line: string }[]; shots: string[]; product: string | null };
export type AdContent = { name: string; headline: string; subline: string; cta: string; product: string | null };
export type PhotoContent = { name: string; product: string | null; backdrop: string; props: string; angle: string; light: string; mood: string };
export type TitleFixContent = { name: string; video_id: string; before: string; after: string; features_used: string[] };
export type CardContent = ReelContent | AdContent | PhotoContent | TitleFixContent;

export type Card = {
  id: string;
  batchId: string;
  brandId: string;
  position: number;
  type: CardType;
  patternId: string;
  patternName: string;
  evidence: string[];
  content: CardContent;
  confidence: Confidence;
  effort: Effort;
  tags: string[];
  status: "pending" | "approved" | "skipped";
  version: number;
};

type Pattern = { id: string; kind: "working" | "not working"; name: string; point: string; evidence: string[] };



// ---------- Context: everything the prompt and the code checks need ----------

type Ctx = {
  analysis: Analysis;
  products: KitProduct[];
  patterns: Pattern[];
  videos: Map<string, VideoStat>;
  outliers: Set<string>;
  eligible: FeatureCompare[];
  bottomIds: Set<string>;
  hinglish: boolean;
  longFormCount: number;
};

function buildCtx(analysis: Analysis, products: KitProduct[]): Ctx {
  const stats = analysis.stats;
  const videos = new Map((stats?.videos ?? []).map((v) => [v.id, v]));
  const patterns: Pattern[] = [
    ...(analysis.llm?.working ?? []).map((p, i) => ({ id: `P${i + 1}`, kind: "working" as const, name: patternName(p), point: p.point, evidence: p.evidence })),
    ...(analysis.llm?.notWorking ?? []).map((p, i) => ({ id: `N${i + 1}`, kind: "not working" as const, name: patternName(p), point: p.point, evidence: p.evidence })),
  ];
  const hinglishTest = titleFeatureDefs.find((f) => f.name.startsWith("Hindi"))!.test;
  return {
    analysis,
    products,
    patterns,
    videos,
    outliers: outlierIds(stats?.videos ?? []),
    eligible: stats ? eligibleTitleFeatures(stats) : [],
    bottomIds: new Set((stats?.bottom ?? []).map((v) => v.id)),
    hinglish: (stats?.top ?? []).some((v) => hinglishTest(v.title)),
    longFormCount: stats?.longForm.count ?? 0,
  };
}

async function loadCtx(brandId: string): Promise<Ctx> {
  const [analysis, kit] = await Promise.all([getAnalysis(brandId), loadKit(brandId)]);
  return buildCtx(analysis, activeProducts(kit));
}

// ---------- Prompt ----------

const SYSTEM = `You are a scrappy content lead at an Indian D2C brand. You write cards your team can shoot or post this week.
How you write:
- Spoken lines, not brochure lines. Write how a person says it out loud to a friend.
- Concrete situations: who, where, what goes wrong. ("Metro mein call drop ho gaya" beats "stay connected".)
- Never use these words: elevate, seamless, unlock, effortless, game-changer, revolutionize.
- Use only the data provided. Never invent products, prices, discounts, dates, brands, people, testimonials or numbers. Do not write numerals except prices copied exactly from the products list.
- Product names must be copied exactly from the products list, or written as "pick a product".
- Hinglish (Roman script) only if hinglish_allowed is true, or if asked for it explicitly.
- Match the brand's voice using the voice_reference titles.
- Return only valid JSON matching the requested shape, with no commentary.`;

const r2 = (n: number | null | undefined) => (n == null ? null : Math.round(n * 100) / 100);

function dataBlock(ctx: Ctx) {
  const stats = ctx.analysis.stats;
  return {
    brand: ctx.analysis.brandName,
    category: ctx.analysis.llm?.brandCategory ?? "not available",
    hinglish_allowed: ctx.hinglish,
    voice_reference: (stats?.top ?? []).slice(0, 3).map((v) => v.title),
    products: ctx.products.length
      ? ctx.products.map((p) => ({ name: p.name, price: p.price ?? "not available", currency: p.price != null ? p.currency || undefined : undefined, has_image: !!p.imageUrl }))
      : "not available",
    patterns: ctx.patterns.map((p) => ({ id: p.id, kind: p.kind, name: p.name, point: p.point, evidence: p.evidence })),
    videos: (stats?.videos ?? []).map((v) => ({ id: v.id, format: v.isShort ? "short" : "long-form", title: v.title.slice(0, 90), lift: r2(v.lift), outlier: ctx.outliers.has(v.id) })),
    bottom_5_for_title_fix: (stats?.bottom ?? []).map((v) => ({ id: v.id, title: v.title, format: v.isShort ? "short" : "long-form" })),
    title_features_allowed: ctx.eligible.length
      ? ctx.eligible.map((f) => ({ feature: f.feature, median_lift_with: r2(f.withMedianLift), median_lift_without: r2(f.withoutMedianLift), videos_with: f.withCount, videos_without: f.withoutCount }))
      : "none",
  };
}

const SHAPES = `Card shapes (every card has "type", "pattern_id", "evidence" and "name" (max 6 words)):
- reel_idea: { "type": "reel_idea", "pattern_id": "P1", "evidence": ["videoId"], "name": "...", "format": "short" | "long-form", "product": "exact product name" | "pick a product",
    "hook_text": "on-screen text for the first 3 seconds", "first_line": "first spoken line, max 12 words",
    "beats": [ { "label": "0-5s hook", "line": "what is said or shown" } ],   // 4 to 6 beats covering a 30-45 second script
    "shots": ["shot 1", "shot 2"] }                                          // the shot list
- static_ad: { "type": "static_ad", "pattern_id": "...", "evidence": [...], "name": "...", "product": "exact product name" | "pick a product",
    "headline": "max 8 words", "subline": "one short line; a price only if copied from the products list, written like ₹1,899", "cta": "2-4 word button text, no price" }
- product_photo: { "type": "product_photo", "pattern_id": "...", "evidence": [...], "name": "...", "product": "exact product name" | "pick a product",
    "backdrop": "...", "props": "...", "angle": "...", "light": "...", "mood": "..." }
- title_fix: { "type": "title_fix", "pattern_id": "...", "evidence": [...], "name": "...", "video_id": "one id from bottom_5_for_title_fix",
    "new_title": "rewritten title using only features from title_features_allowed", "features_used": ["feature name"] }
Rules for every card:
- Build each card from exactly one pattern (pattern_id) and cite 1-4 supporting video IDs from "videos" in "evidence".
- A video can support only one pattern. Don't cite a video for a pattern other than the one it already backs.
- Prefer non-outlier videos as evidence; outliers are probably paid or celebrity-driven.`;

const titleFixPossible = (ctx: Ctx) => ctx.eligible.length > 0 && ctx.bottomIds.size > 0;

const defaultMix = (ctx: Ctx): Record<CardType, number> =>
  titleFixPossible(ctx) ? { reel_idea: 2, static_ad: 2, product_photo: 1, title_fix: 1 } : { reel_idea: 3, static_ad: 2, product_photo: 1, title_fix: 0 };

function batchPrompt(ctx: Ctx, mix: Record<CardType, number>, plan: BatchPlan | null, previous: string[]) {
  const counts = (Object.entries(mix) as [CardType, number][])
    .filter(([, n]) => n > 0)
    .map(([t, n]) => `${n} ${t}`)
    .join(", ");
  const style = plan ? planForPrompt(plan, CHIP_RULES) : "";
  return [
    `DATA:\n${JSON.stringify(dataBlock(ctx), null, 1)}`,
    `${SHAPES}\n- Make exactly one card an exploration: something this channel hasn't tried yet, citing at most one video.`,
    style ? `What this team has shown it wants:\n${style}` : "",
    previous.length ? `The team has already seen these cards; don't repeat their ideas: ${previous.join(" / ")}` : "",
    `Return JSON: { "cards": [ ...exactly 6 cards: ${counts} ] }`,
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ---------- Validation in code ----------

const Base = { pattern_id: z.string(), evidence: z.array(z.string()).default([]), name: z.string().min(2) };
const Raw = {
  reel_idea: z.object({ ...Base, type: z.literal("reel_idea"), format: z.enum(["short", "long-form"]).catch("short"), product: z.string().default("pick a product"), hook_text: z.string().min(2), first_line: z.string().min(2), beats: z.array(z.object({ label: z.string(), line: z.string().min(2) })).min(2).max(8), shots: z.array(z.string().min(2)).min(1).max(10) }),
  static_ad: z.object({ ...Base, type: z.literal("static_ad"), product: z.string().default("pick a product"), headline: z.string().min(2), subline: z.string().min(2), cta: z.string().min(2) }),
  product_photo: z.object({ ...Base, type: z.literal("product_photo"), product: z.string().default("pick a product"), backdrop: z.string(), props: z.string(), angle: z.string(), light: z.string(), mood: z.string() }),
  title_fix: z.object({ ...Base, type: z.literal("title_fix"), video_id: z.string(), new_title: z.string().min(5), features_used: z.array(z.string()).default([]) }),
};

type Checked = Omit<Card, "id" | "batchId" | "brandId" | "position" | "status" | "version">;

const isPick = (p: string) => !p.trim() || /pick a product|not available/i.test(p);

/**
 * Validates one raw card against the DB: real pattern, real video IDs, real product,
 * no invented numbers, word limits, title-fix feature rules. Computes confidence, effort and tags.
 * Returns null when the card has to be dropped.
 */
function checkCard(raw: unknown, ctx: Ctx, allowed: Set<string>, claimed: Map<string, string>, forceType?: CardType): Checked | null {
  const type = (raw as { type?: string })?.type as CardType;
  if (!type || !(type in Raw) || (forceType && type !== forceType)) return null;
  const parsed = Raw[type].safeParse(raw);
  if (!parsed.success) return null;
  const c = parsed.data;

  const pattern = ctx.patterns.find((p) => p.id === c.pattern_id);
  if (!pattern) return null;

  // Every cited video must be in the DB; otherwise the card goes.
  const cited = [...new Set(c.evidence)];
  if (cited.some((id) => !ctx.videos.has(id))) return null;
  // The same video can't support two different patterns.
  const evidence = cited.filter((id) => {
    const owner = claimed.get(id);
    if (owner && owner !== pattern.id) return false;
    claimed.set(id, pattern.id);
    return true;
  });

  // Products must be real (from the brand kit) or "pick a product".
  let product: KitProduct | null = null;
  if ("product" in c && !isPick(c.product)) {
    product = ctx.products.find((p) => p.name.toLowerCase() === c.product.trim().toLowerCase()) ?? null;
    if (!product) return null;
  }
  const productName = product?.name ?? null;
  const clean = (t: string) => unban(scrubNumbers(t, allowed));
  const name = maxWords(clean(c.name), 6) || pattern.name;

  let content: CardContent;
  let cardFormat: "short" | "long-form" | "any" = "any";
  let effort: Effort;
  if (c.type === "reel_idea") {
    const beats = c.beats.map((b) => ({ label: maxWords(clean(b.label), 6), line: clean(b.line) })).filter((b) => b.line);
    const first = maxWords(clean(c.first_line), 12);
    if (beats.length < 2 || !first) return null;
    content = { name, format: c.format, hook_text: clean(c.hook_text), first_line: first, beats, shots: c.shots.map(clean).filter(Boolean), product: productName };
    cardFormat = c.format;
    effort = c.format === "long-form" || c.shots.length > 4 ? "shoot day" : "1 hour";
  } else if (c.type === "static_ad") {
    // Headlines and CTAs are too short to trim a sentence from: an invented number drops the card.
    if (!numbersAllowed(c.headline, allowed) || !numbersAllowed(c.cta, allowed)) return null;
    // A CTA never carries a price; trailing "at ₹" / "for INR" fragments are trimmed.
    const cta = maxWords(unban(c.cta).replace(/\s*(?:(?:at|for)\s+)?(?:₹|rs\.?|inr)\s*[\d,]*\s*$/i, ""), 4).replace(/\s+(?:at|for|₹|rs\.?|inr)$/i, "");
    content = { name, headline: maxWords(unban(c.headline), 8), subline: clean(c.subline), cta: cta || "Shop now", product: productName };
    effort = product?.imageUrl ? "10 min" : "1 hour";
  } else if (c.type === "product_photo") {
    content = { name, product: productName, backdrop: clean(c.backdrop), props: clean(c.props), angle: clean(c.angle), light: clean(c.light), mood: clean(c.mood) };
    effort = "1 hour";
  } else {
    // Title fix: a real bottom-5 video, only features that showed higher lift with 5+ videos on each side.
    const video = ctx.videos.get(c.video_id);
    if (!video || !ctx.bottomIds.has(c.video_id) || !ctx.eligible.length) return null;
    const after = unban(c.new_title.trim());
    // Numbers in a title must belong to this video (its title or description), not to another product.
    if (!numbersAllowed(after, allowedNumbers(`${video.title} ${video.description}`))) return null;
    const eligibleNames = new Set(ctx.eligible.map((f) => f.feature));
    const added = titleFeatureDefs.filter((f) => f.test(after) && !f.test(video.title)).map((f) => f.name);
    if (added.some((f) => !eligibleNames.has(f))) return null;
    const used = titleFeatureDefs.filter((f) => eligibleNames.has(f.name) && f.test(after)).map((f) => f.name);
    if (!used.length || after.toLowerCase() === video.title.toLowerCase()) return null;
    content = { name, video_id: video.id, before: video.title, after, features_used: used };
    cardFormat = video.isShort ? "short" : "long-form";
    effort = "10 min";
    if (!evidence.includes(video.id) && !claimed.has(video.id)) {
      // The video being fixed is part of the evidence for its own card.
      claimed.set(video.id, pattern.id);
      evidence.push(video.id);
    }
  }

  // Confidence, computed in code. A card stands on its pattern's videos plus the ones it cites.
  for (const id of pattern.evidence) if (!evidence.includes(id) && claimed.get(id) === pattern.id) evidence.push(id);
  const outlierOnly = evidence.length > 0 && evidence.every((id) => ctx.outliers.has(id));
  const support = evidence.filter((id) => {
    const v = ctx.videos.get(id)!;
    if (ctx.outliers.has(id)) return false;
    return cardFormat === "any" || (cardFormat === "short" ? v.isShort : !v.isShort);
  }).length;
  let confidence: Confidence = outlierOnly ? "new bet" : support >= 3 ? "backed by your data" : support === 2 ? "partly backed" : "new bet";
  if (confidence === "backed by your data" && cardFormat === "long-form" && ctx.longFormCount < 5) confidence = "partly backed";
  const tags = outlierOnly ? ["single-hit"] : [];

  return { type: c.type, patternId: pattern.id, patternName: pattern.name, evidence, content, confidence, effort, tags };
}

function checkBatch(rawCards: unknown[], ctx: Ctx, allowed: Set<string>, mix: Record<CardType, number>) {
  const claimed = new Map<string, string>();
  for (const p of ctx.patterns) for (const id of p.evidence) if (!claimed.has(id)) claimed.set(id, p.id);
  const counts: Record<string, number> = {};
  const out: Checked[] = [];
  let dropped = 0;
  for (const raw of rawCards) {
    const card = checkCard(raw, ctx, allowed, claimed);
    const cap = card ? mix[card.type] : 0;
    if (!card || (counts[card.type] ?? 0) >= cap) {
      dropped++;
      continue;
    }
    counts[card.type] = (counts[card.type] ?? 0) + 1;
    out.push(card);
  }
  return { cards: out.slice(0, 6), dropped };
}

const BatchOut = z.object({ cards: z.array(z.unknown()).min(1) });

// ---------- Persistence ----------

function rowToCard(r: typeof schema.cards.$inferSelect): Card {
  return {
    id: r.id,
    batchId: r.batchId,
    brandId: r.brandId,
    position: r.position,
    type: r.type as CardType,
    patternId: r.patternId,
    patternName: r.patternName,
    evidence: r.evidence as string[],
    content: r.content as CardContent,
    confidence: r.confidence as Confidence,
    effort: r.effort as Effort,
    tags: r.tags as string[],
    status: r.status as Card["status"],
    version: r.version,
  };
}

// Columns written for a checked card, on the card row and on each version row.
const scored = (c: Checked) => ({ content: c.content, evidence: c.evidence, confidence: c.confidence, effort: c.effort, tags: c.tags });

/** The plan the latest batch was made with (null for a first batch). */
export async function latestPlan(brandId: string): Promise<BatchPlan | null> {
  if (!db) return null;
  const [batch] = await db.select({ plan: schema.cardBatches.plan }).from(schema.cardBatches).where(eq(schema.cardBatches.brandId, brandId)).orderBy(desc(schema.cardBatches.createdAt)).limit(1);
  return (batch?.plan as BatchPlan | null) ?? null;
}

export async function cardsTitleFixPossible(brandId: string) {
  return titleFixPossible(await loadCtx(brandId));
}

export async function getFeed(brandId: string): Promise<Card[] | null> {
  if (!db) return null;
  const [batch] = await db.select().from(schema.cardBatches).where(eq(schema.cardBatches.brandId, brandId)).orderBy(desc(schema.cardBatches.createdAt)).limit(1);
  if (!batch) return null;
  const rows = await db.select().from(schema.cards).where(eq(schema.cards.batchId, batch.id)).orderBy(asc(schema.cards.position));
  return rows.map(rowToCard);
}

/**
 * One LLM call → up to 6 validated cards, stored as a new batch. With a plan (Get the next 6),
 * the mix, default chips and avoided products come from the team's own actions.
 */
export async function generateBatch(brandId: string, plan: BatchPlan | null = null): Promise<{ cards: Card[]; dropped: number }> {
  if (!db) throw new Error("DATABASE_URL is required for cards");
  // A batch made in the last 2 minutes is reused, so a double load doesn't spend two calls.
  const [recent] = await db
    .select()
    .from(schema.cardBatches)
    .where(and(eq(schema.cardBatches.brandId, brandId), gt(schema.cardBatches.createdAt, new Date(Date.now() - 120_000))))
    .limit(1);
  if (recent && !plan) return { cards: (await getFeed(brandId)) ?? [], dropped: 0 };

  const ctx = await loadCtx(brandId);
  if (!ctx.patterns.length) throw new Error("No patterns from the channel yet, so there's nothing to build cards from.");
  // Products the team only ever skipped are left out of the prompt and the checks.
  if (plan?.avoidProducts.length) ctx.products = ctx.products.filter((p) => !plan.avoidProducts.includes(p.name));
  const mix = plan?.mix ?? defaultMix(ctx);
  const seen = await db.select({ content: schema.cards.content }).from(schema.cards).where(eq(schema.cards.brandId, brandId)).orderBy(desc(schema.cards.createdAt)).limit(18);
  const prompt = batchPrompt(ctx, mix, plan, seen.map((r) => (r.content as { name: string }).name));
  const allowed = allowedNumbers(prompt);
  const ok = (t: string) => BatchOut.safeParse(safeJson(t)).success;
  const text = await complete(SYSTEM, [{ role: "user", content: prompt }], { purpose: "cards", json: true, accept: ok });
  const parsed = BatchOut.safeParse(safeJson(text));
  if (!parsed.success) throw new Error("The card writer returned something unreadable. Try again.");
  const { cards: checked, dropped } = checkBatch(parsed.data.cards, ctx, allowed, mix);
  if (!checked.length) throw new Error("None of the generated cards passed the checks. Try again.");

  const batchId = randomUUID();
  await db.insert(schema.cardBatches).values({ id: batchId, brandId, plan });
  const rows = checked.map((c, i) => ({
    id: randomUUID(),
    batchId,
    brandId,
    position: i,
    type: c.type,
    patternId: c.patternId,
    patternName: c.patternName,
    ...scored(c),
    status: "pending",
    version: 1,
  }));
  await db.insert(schema.cards).values(rows);
  await db.insert(schema.cardVersions).values(rows.map((r) => ({ cardId: r.id, version: 1, source: "generated", content: r.content, evidence: r.evidence, confidence: r.confidence, effort: r.effort, tags: r.tags })));
  return { cards: (await getFeed(brandId)) ?? [], dropped };
}

async function loadCard(cardId: string) {
  if (!db) throw new Error("DATABASE_URL is required for cards");
  const [row] = await db.select().from(schema.cards).where(eq(schema.cards.id, cardId)).limit(1);
  if (!row) throw new Error("Card not found");
  return rowToCard(row);
}

const CHIP_RULES: Record<ImproveChip, string> = {
  shorter: "Make every line about half as long.",
  funnier: "Make it funnier with a real everyday Indian situation, not a pun.",
  "more premium": "Make it feel more premium: calmer words, no exclamation marks, more sensory detail.",
  Hinglish: "Write the spoken and on-screen lines in natural Hinglish (Roman script).",
  "add offer": "Add an offer line using only a real price from the products list. Never invent a discount, percentage, free gift or date.",
  "other product": "Feature a different product from the products list than the current one.",
};

function cardForPrompt(card: Card) {
  const c = card.content as CardContent & Record<string, unknown>;
  const base = { type: card.type, pattern_id: card.patternId, evidence: card.evidence, ...c };
  if (card.type === "title_fix") {
    const t = c as TitleFixContent;
    return { type: card.type, pattern_id: card.patternId, evidence: card.evidence, name: t.name, video_id: t.video_id, new_title: t.after, features_used: t.features_used };
  }
  return { ...base, product: (c as { product?: string | null }).product ?? "pick a product" };
}

async function rewrite(card: Card, ask: string, purpose: string) {
  const ctx = await loadCtx(card.brandId);
  const prompt = `DATA:\n${JSON.stringify(dataBlock(ctx), null, 1)}\n\n${SHAPES}\n\nCURRENT CARD:\n${JSON.stringify(cardForPrompt(card), null, 1)}\n\n${ask}`;
  const allowed = allowedNumbers(prompt);
  return { ctx, prompt, allowed, text: await complete(SYSTEM, [{ role: "user", content: prompt }], { purpose, json: true, accept: (t) => safeJson(t) != null }) };
}

function claimsExcept(ctx: Ctx, patternId: string) {
  // Other patterns keep their videos; this card's own pattern may reuse its evidence.
  const claimed = new Map<string, string>();
  for (const p of ctx.patterns) if (p.id !== patternId) for (const id of p.evidence) if (!claimed.has(id)) claimed.set(id, p.id);
  return claimed;
}

async function saveVersion(card: Card, checked: Checked, source: string, chips: string[] | null, note: string | null) {
  const version = card.version + 1;
  await db!.insert(schema.cardVersions).values({ cardId: card.id, version, source, ...scored(checked), chips, note });
  await db!
    .update(schema.cards)
    .set({ ...scored(checked), version })
    .where(eq(schema.cards.id, card.id));
  return loadCard(card.id);
}

/** Improve: regenerates only this card in one call, keeps version history. */
export async function improveCard(cardId: string, chips: ImproveChip[], note: string) {
  const card = await loadCard(cardId);
  const rules = chips.map((c) => `- ${CHIP_RULES[c]}`).join("\n");
  const ask = `Rewrite this one card. Keep "type" as ${card.type} and "pattern_id" as ${card.patternId}.\n${rules}${note.trim() ? `\n- The team says: "${note.trim().slice(0, 300)}"` : ""}\nReturn JSON: { "card": { ...one card } }`;
  const { ctx, allowed, text } = await rewrite(card, ask, "improve");
  const raw = (safeJson(text) as { card?: unknown })?.card;
  const checked = checkCard(raw, ctx, allowed, claimsExcept(ctx, card.patternId), card.type);
  if (!checked) throw new Error("The rewrite didn't pass the checks (e.g. it named a product that isn't in your kit). Try different chips.");
  return saveVersion(card, checked, "improve", chips, note.trim() || null);
}

/** Remix: three alternative takes on the same card in one call, stored as options. */
export async function remixCard(cardId: string) {
  const card = await loadCard(cardId);
  const ask = `Write 3 genuinely different takes on this card: a different angle, situation or hook each time. Keep "type" as ${card.type} and "pattern_id" as ${card.patternId}.\nReturn JSON: { "cards": [ card, card, card ] }`;
  const { ctx, allowed, text } = await rewrite(card, ask, "remix");
  const raws = ((safeJson(text) as { cards?: unknown[] })?.cards ?? []).slice(0, 3);
  const options: { versionId: number; content: CardContent; confidence: Confidence; effort: Effort }[] = [];
  for (const raw of raws) {
    const checked = checkCard(raw, ctx, allowed, claimsExcept(ctx, card.patternId), card.type);
    if (!checked) continue;
    const [row] = await db!.insert(schema.cardVersions).values({ cardId, version: null, source: "remix-option", ...scored(checked) }).returning({ id: schema.cardVersions.id });
    options.push({ versionId: row.id, content: checked.content, confidence: checked.confidence, effort: checked.effort });
  }
  if (!options.length) throw new Error("None of the remixes passed the checks. Try again.");
  return { card, options };
}

/** Picks one remix option as the card's new current version. */
export async function pickRemix(cardId: string, versionId: number) {
  const card = await loadCard(cardId);
  const [opt] = await db!.select().from(schema.cardVersions).where(and(eq(schema.cardVersions.id, versionId), eq(schema.cardVersions.cardId, cardId))).limit(1);
  if (!opt || opt.source !== "remix-option") throw new Error("Remix option not found");
  // Options were checked and scored when the remix ran, so picking just copies them over.
  const version = card.version + 1;
  await db!.update(schema.cardVersions).set({ version }).where(eq(schema.cardVersions.id, versionId));
  await db!
    .update(schema.cards)
    .set({ content: opt.content, evidence: opt.evidence ?? card.evidence, confidence: opt.confidence ?? card.confidence, effort: opt.effort ?? card.effort, tags: opt.tags ?? [], version })
    .where(eq(schema.cards.id, cardId));
  return loadCard(cardId);
}

export async function cardVersions(cardId: string) {
  if (!db) return [];
  return db.select().from(schema.cardVersions).where(eq(schema.cardVersions.cardId, cardId)).orderBy(asc(schema.cardVersions.id));
}

export async function getCard(cardId: string) {
  return loadCard(cardId);
}
