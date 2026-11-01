import { randomBytes } from "node:crypto";
import { asc, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Analysis } from "./analyze";
import type { Card } from "./cards";

/** Creates a share link for the brand's latest batch. */
export async function createShare(brandId: string) {
  if (!db) throw new Error("DATABASE_URL is required");
  const [batch] = await db.select().from(schema.cardBatches).where(eq(schema.cardBatches.brandId, brandId)).orderBy(desc(schema.cardBatches.createdAt)).limit(1);
  if (!batch) throw new Error("Make some cards first");
  const token = randomBytes(9).toString("base64url");
  await db.insert(schema.shareLinks).values({ token, brandId, batchId: batch.id });
  return token;
}

/** A shared feed reads only what's stored: the analysis row (any age), the kit and that batch's cards. */
export async function loadShare(token: string) {
  if (!db) return null;
  const [link] = await db.select().from(schema.shareLinks).where(eq(schema.shareLinks.token, token)).limit(1);
  if (!link) return null;
  const [analysisRow] = await db.select().from(schema.analyses).where(eq(schema.analyses.id, link.brandId)).limit(1);
  if (!analysisRow) return null;
  const rows = await db.select().from(schema.cards).where(eq(schema.cards.batchId, link.batchId)).orderBy(asc(schema.cards.position));
  const cards: Card[] = rows.map((r) => ({
    id: r.id,
    batchId: r.batchId,
    brandId: r.brandId,
    position: r.position,
    type: r.type as Card["type"],
    patternId: r.patternId,
    patternName: r.patternName,
    evidence: r.evidence as string[],
    content: r.content as Card["content"],
    confidence: r.confidence as Card["confidence"],
    effort: r.effort as Card["effort"],
    tags: r.tags as string[],
    status: "pending", // each viewer decides for themselves
    version: r.version,
  }));
  return { link, analysis: analysisRow.data as Analysis, cards };
}

export async function recordOpen(token: string) {
  if (!db) return;
  await db
    .update(schema.shareLinks)
    .set({ opens: sql`${schema.shareLinks.opens} + 1`, firstOpenedAt: sql`coalesce(${schema.shareLinks.firstOpenedAt}, now())` })
    .where(eq(schema.shareLinks.token, token));
}
