// Pre-caches 3 example brands so the homepage chips open instantly.
// Usage: npm run seed            (default brands)
//        npm run seed -- "Brand A" "Brand B" "Brand C"
import "./load-env";
import { db, schema } from "@/db";
import { newTracker, searchChannels, parseYouTubeRef, resolveRef } from "@/lib/youtube";
import { getAnalysis } from "@/lib/analyze";
import { spokenText } from "@/lib/brain";

// Names are searched (top result wins); @handles and channel links are resolved exactly.
const names = process.argv.slice(2).length ? process.argv.slice(2) : ["Bombay Shaving Company", "Mamaearth", "@boat-lifestyle"];

async function warmBrain(texts: string[]) {
  const url = process.env.TRIBE_WORKER_URL?.replace(/\/$/, "");
  const secret = process.env.TRIBE_WORKER_SECRET;
  if (!url || !secret) return console.log("  (skipping brain warm-up: worker not configured)");
  // The worker caches results by script, so the homepage demo gets instant brain checks too.
  await Promise.all(
    texts.map((text) =>
      fetch(`${url}/predict`, { method: "POST", headers: { authorization: `Bearer ${secret}`, "content-type": "application/json" }, body: JSON.stringify({ text }), signal: AbortSignal.timeout(600_000) })
        .then((r) => console.log(`  brain check: ${r.status}`))
        .catch((e) => console.log(`  brain check failed: ${e.message}`))
    )
  );
}

async function main() {
  if (!db) throw new Error("DATABASE_URL is required for seeding");
  for (const name of names) {
    console.log(`→ ${name}`);
    const ref = parseYouTubeRef(name);
    const [top] = ref ? [await resolveRef(newTracker("seed"), ref)].filter((c) => c !== null) : await searchChannels(newTracker("seed"), name);
    if (!top) {
      console.log("  no channel found, skipped");
      continue;
    }
    const a = await getAnalysis(top.id, null, { fresh: true });
    if (!a.llm) {
      console.log(`  analysis failed: ${a.llmError}`);
      continue;
    }
    await db
      .insert(schema.featuredBrands)
      .values({ channelId: top.id, name: a.brandName, thumbnail: top.thumbnail })
      .onConflictDoUpdate({ target: schema.featuredBrands.channelId, set: { name: a.brandName, thumbnail: top.thumbnail, createdAt: new Date() } });
    console.log(`  cached ${a.brandName} (${top.id}), ${a.quotaUnits} quota units`);
    await warmBrain(a.llm.ideas.map(spokenText));
  }
}

main().then(
  () => process.exit(0),
  (e) => {
    console.error(e);
    process.exit(1);
  }
);
