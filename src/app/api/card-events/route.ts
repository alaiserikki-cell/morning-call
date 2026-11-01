import { NextResponse } from "next/server";
import { z } from "zod";
import { getCard } from "@/lib/cards";
import { logCardEvent } from "@/lib/card-events";
import { SKIP_REASONS } from "@/lib/card-constants";

// Approve and Skip land here (Improve and Remix are logged by their own routes).
export async function POST(req: Request) {
  const body = z
    .object({
      cardId: z.string().uuid(),
      action: z.enum(["approve", "skip"]),
      reason: z.enum(SKIP_REASONS).nullable().optional(),
      secondsToDecide: z.number().int().min(0).max(86400).nullable().optional(),
      viewerId: z.string().max(64).nullable().optional(),
      shareToken: z.string().max(64).nullable().optional(),
    })
    .safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "bad event" }, { status: 400 });
  try {
    const card = await getCard(body.data.cardId);
    await logCardEvent(card, body.data.action, body.data);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "couldn't log" }, { status: 500 });
  }
}
