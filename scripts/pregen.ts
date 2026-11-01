// Pre-generates the homepage example feeds: a fresh analysis (named patterns) and one batch of 6 cards each.
// Usage: npx tsx scripts/pregen.ts [channelId ...]
import "./load-env";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { getAnalysis } from "@/lib/analyze";
import { generateBatch } from "@/lib/cards";

const ids = process.argv.slice(2).length ? process.argv.slice(2) : ["UCY3JXaO_v8H3E6hTYUp5qWQ", "UC5qhqSIcahBKKMEdLPFqeVA", "UCfy6FXs2068R9zo8Cfdo2mA"];

(async () => {
  for (const id of ids) {
    const a = await getAnalysis(id, null, { fresh: true });
    if (!a.llm) {
      console.log(`${id}: analysis failed: ${a.llmError}`);
      continue;
    }
    // Start the example from a clean feed.
    const old = await db!.select({ id: schema.cardBatches.id }).from(schema.cardBatches).where(eq(schema.cardBatches.brandId, id));
    for (const b of old) {
      const cards = await db!.select({ id: schema.cards.id }).from(schema.cards).where(eq(schema.cards.batchId, b.id));
      for (const c of cards) await db!.delete(schema.cardVersions).where(eq(schema.cardVersions.cardId, c.id));
      await db!.delete(schema.cards).where(eq(schema.cards.batchId, b.id));
      await db!.delete(schema.cardBatches).where(eq(schema.cardBatches.id, b.id));
    }
    const { cards, dropped } = await generateBatch(id);
    console.log(`${a.brandName}: patterns=${a.llm.working.map((p) => p.name).join(" / ")} | cards=${cards.length} dropped=${dropped}`);
    for (const c of cards) console.log(`   [${c.type}] ${(c.content as { name: string }).name} | ${c.confidence} | ${c.effort} | ${c.tags.join(",")} | product=${(c.content as { product?: string | null }).product ?? "-"}`);
  }
  process.exit(0);
})();
