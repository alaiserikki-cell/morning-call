import { NextResponse } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";

const Event = z.object({
  brand: z.string().max(200),
  category: z.string().max(200).nullable().optional(),
  ideaFormat: z.string().max(40),
  action: z.enum(["use", "edit", "skip"]),
  reason: z.enum(["off-brand", "wrong product", "too much effort", "done before", "weak idea"]).nullable().optional(),
  originalText: z.string().max(5000).nullable().optional(),
  editedText: z.string().max(5000).nullable().optional(),
  secondsToClick: z.number().int().min(0).max(86400).nullable().optional(),
});

export async function POST(req: Request) {
  const parsed = Event.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "bad event" }, { status: 400 });
  if (!db) return NextResponse.json({ ok: true, stored: false });
  await db.insert(schema.ideaEvents).values(parsed.data);
  return NextResponse.json({ ok: true, stored: true });
}
