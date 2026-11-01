import { NextResponse } from "next/server";
import { remixCard } from "@/lib/cards";
import { LlmBusyError } from "@/lib/llm-provider";

export const maxDuration = 60;

// Three alternative takes in one call. The Remix event is logged when one is picked.
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  try {
    return NextResponse.json(await remixCard(id));
  } catch (e) {
    if (e instanceof LlmBusyError) return NextResponse.json({ error: e.message, busy: true }, { status: 429 });
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't remix" }, { status: 500 });
  }
}
