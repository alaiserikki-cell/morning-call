import { NextResponse } from "next/server";
import { z } from "zod";
import { generateBatch, getFeed } from "@/lib/cards";
import { LlmBusyError } from "@/lib/llm-provider";

export const maxDuration = 60;

// Returns the brand's latest 6 cards, generating them (one LLM call) when there are none yet.
export async function POST(req: Request) {
  const body = z.object({ brandId: z.string().min(3).max(200) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  try {
    const existing = await getFeed(body.data.brandId);
    if (existing?.length) return NextResponse.json({ cards: existing });
    const { cards, dropped } = await generateBatch(body.data.brandId);
    return NextResponse.json({ cards, dropped });
  } catch (e) {
    if (e instanceof LlmBusyError) return NextResponse.json({ error: e.message, busy: true }, { status: 429 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't write cards" }, { status: 500 });
  }
}
