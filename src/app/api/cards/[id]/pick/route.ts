import { NextResponse } from "next/server";
import { z } from "zod";
import { pickRemix } from "@/lib/cards";
import { logCardEvent } from "@/lib/card-events";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const body = z
    .object({
      versionId: z.number().int(),
      secondsToDecide: z.number().int().min(0).max(86400).nullable().optional(),
      viewerId: z.string().max(64).nullable().optional(),
      shareToken: z.string().max(64).nullable().optional(),
    })
    .safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  try {
    const card = await pickRemix(id, body.data.versionId);
    await logCardEvent(card, "remix", { ...body.data, chips: [`picked option ${body.data.versionId}`] });
    return NextResponse.json({ card });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't pick" }, { status: 500 });
  }
}
