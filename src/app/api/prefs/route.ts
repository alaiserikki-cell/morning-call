import { NextResponse } from "next/server";
import { cardsTitleFixPossible } from "@/lib/cards";
import { computePrefs, learnedSentences, MIN_ACTIONS_TO_LEARN, planBatch } from "@/lib/prefs";

export const dynamic = "force-dynamic";

// What the next batch would change, from actions so far (no LLM call).
export async function GET(req: Request) {
  const brandId = new URL(req.url).searchParams.get("brandId");
  if (!brandId) return NextResponse.json({ error: "brandId required" }, { status: 400 });
  const prefs = await computePrefs(brandId);
  if (prefs.actions < MIN_ACTIONS_TO_LEARN) return NextResponse.json({ actions: prefs.actions, learned: [] });
  const plan = planBatch(prefs, await cardsTitleFixPossible(brandId));
  return NextResponse.json({ actions: prefs.actions, learned: learnedSentences(plan.learned, "next") });
}
