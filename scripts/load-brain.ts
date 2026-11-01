// Stores real TRIBE v2 results (e.g. from Colab) keyed by sha256 of the script text.
// Usage: npx tsx scripts/load-brain.ts <scripts.json> <results.json> <source>
import "./load-env";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { db, schema } from "@/db";

const [scriptsPath, resultsPath, source = "colab-t4"] = process.argv.slice(2);
const scripts: { name: string; text: string }[] = JSON.parse(readFileSync(scriptsPath, "utf8"));
const results: Record<string, unknown> = JSON.parse(readFileSync(resultsPath, "utf8"));

(async () => {
  for (const [i, s] of scripts.entries()) {
    const result = results[String(i + 1)];
    if (!result) continue;
    const textHash = createHash("sha256").update(s.text).digest("hex");
    await db!
      .insert(schema.brainResults)
      .values({ textHash, result, source })
      .onConflictDoUpdate({ target: schema.brainResults.textHash, set: { result, source } });
    console.log(`stored ${s.name}`);
  }
  process.exit(0);
})();
