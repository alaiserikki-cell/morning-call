import { asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Card } from "./cards";
import { cardText } from "./card-text";
import { getCachedAnalysis } from "./cache";
import type { Analysis } from "./analyze";

export type CardAction = "approve" | "improve" | "remix" | "skip";

/**
 * Writes one row to card_events. Original text is the card as first generated; final text is
 * the card as it stands after the action. Throws on failure so callers can surface it.
 */
export async function logCardEvent(
  card: Card,
  action: CardAction,
  e: { chips?: string[] | null; reason?: string | null; secondsToDecide?: number | null; viewerId?: string | null; shareToken?: string | null },
) {
  if (!db) throw new Error("DATABASE_URL is required");
  const [first] = await db.select().from(schema.cardVersions).where(eq(schema.cardVersions.cardId, card.id)).orderBy(asc(schema.cardVersions.id)).limit(1);
  const analysis = await getCachedAnalysis<Analysis>(card.brandId);
  await db.insert(schema.cardEvents).values({
    brandId: card.brandId,
    cardId: card.id,
    category: analysis?.llm?.brandCategory ?? null,
    cardType: card.type,
    action,
    chips: e.chips ?? null,
    reason: e.reason ?? null,
    originalText: first ? cardText(card.type, first.content as Card["content"]) : null,
    finalText: cardText(card.type, card.content),
    secondsToDecide: e.secondsToDecide ?? null,
    viewerId: e.viewerId ?? null,
    shareToken: e.shareToken ?? null,
  });
  // On a shared link each viewer decides for themselves, so the brand's own card status is untouched.
  if ((action === "approve" || action === "skip") && !e.shareToken) {
    await db.update(schema.cards).set({ status: action === "approve" ? "approved" : "skipped" }).where(eq(schema.cards.id, card.id));
  }
}
