import { NextResponse } from "next/server";
import { z } from "zod";
import { IMPROVE_CHIPS, improveCard } from "@/lib/cards";
import { logCardEvent } from "@/lib/card-events";
import { LlmBusyError } from "@/lib/llm-provider";

export const maxDuration = 60;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = z
    .object({
      chips: z.array(z.enum(IMPROVE_CHIPS)).max(6).default([]),
      note: z.string().max(300).default(""),
      secondsToDecide: z.number().int().min(0).max(86400).nullable().optional(),
      viewerId: z.string().max(64).nullable().optional(),
      shareToken: z.string().max(64).nullable().optional(),
    })
    .safeParse(await req.json().catch(() => null));
  if (!body.success || (!body.data.chips.length && !body.data.note.trim())) return NextResponse.json({ error: "Pick a chip or say what to change." }, { status: 400 });
  try {
    const card = await improveCard(id, body.data.chips, body.data.note);
    const note = body.data.note.trim();
    await logCardEvent(card, "improve", { ...body.data, chips: [...body.data.chips, ...(note ? [`note: ${note}`] : [])] });
    return NextResponse.json({ card });
  } catch (e) {
    if (e instanceof LlmBusyError) return NextResponse.json({ error: e.message, busy: true }, { status: 429 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't improve" }, { status: 500 });
  }
}
