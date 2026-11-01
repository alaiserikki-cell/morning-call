import { NextResponse } from "next/server";
import { z } from "zod";
import { cardsTitleFixPossible, generateBatch } from "@/lib/cards";
import { computePrefs, learnedSentences, planBatch } from "@/lib/prefs";
import { LlmBusyError } from "@/lib/llm-provider";

export const maxDuration = 60;

// "Get the next 6": plans the mix from the team's own actions, then one LLM call.
export async function POST(req: Request) {
  const body = z.object({ brandId: z.string().min(3).max(200) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  try {
    const prefs = await computePrefs(body.data.brandId);
    const plan = planBatch(prefs, await cardsTitleFixPossible(body.data.brandId));
    const { cards, dropped } = await generateBatch(body.data.brandId, plan);
    return NextResponse.json({ cards, dropped, learned: prefs.actions >= 3 ? learnedSentences(plan.learned, "this") : [] });
  } catch (e) {
    if (e instanceof LlmBusyError) return NextResponse.json({ error: e.message, busy: true }, { status: 429 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't write the next cards" }, { status: 500 });
  }
}
