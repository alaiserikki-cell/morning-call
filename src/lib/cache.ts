import { eq, gt, and } from "drizzle-orm";
import { db, schema } from "@/db";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function getCachedAnalysis<T>(id: string): Promise<T | null> {
  if (!db) return null;
  try {
    const rows = await db
      .select()
      .from(schema.analyses)
      .where(eq(schema.analyses.id, id))
      .limit(1);
    const row = rows[0];
    if (!row) return null;
    if (row.createdAt.getTime() > Date.now() - DAY_MS) return row.data as T;
    // Seeded homepage examples never expire, so the demo stays instant.
    const featured = await db.select().from(schema.featuredBrands).where(eq(schema.featuredBrands.channelId, id)).limit(1);
    return featured.length ? (row.data as T) : null;
  } catch (e) {
    console.error("cache read failed", e);
    return null;
  }
}

export async function setCachedAnalysis(id: string, data: unknown) {
  if (!db) return;
  try {
    await db
      .insert(schema.analyses)
      .values({ id, data, createdAt: new Date() })
      .onConflictDoUpdate({ target: schema.analyses.id, set: { data, createdAt: new Date() } });
  } catch (e) {
    console.error("cache write failed", e);
  }
}

export async function getCachedSearch<T>(query: string): Promise<T | null> {
  if (!db) return null;
  try {
    const rows = await db
      .select()
      .from(schema.searchCache)
      .where(and(eq(schema.searchCache.query, query), gt(schema.searchCache.createdAt, new Date(Date.now() - DAY_MS))))
      .limit(1);
    return (rows[0]?.results as T) ?? null;
  } catch {
    return null;
  }
}

export async function setCachedSearch(query: string, results: unknown) {
  if (!db) return;
  try {
    await db
      .insert(schema.searchCache)
      .values({ query, results, createdAt: new Date() })
      .onConflictDoUpdate({ target: schema.searchCache.query, set: { results, createdAt: new Date() } });
  } catch (e) {
    console.error("search cache write failed", e);
  }
}

export async function logQuota(requestId: string, endpoint: string, units: number) {
  if (!db) return;
  try {
    await db.insert(schema.quotaLog).values({ requestId, endpoint, units });
  } catch (e) {
    console.error("quota log failed", e);
  }
}
