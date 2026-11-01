import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/db";
import type { Analysis } from "@/lib/analyze";

// End-of-feed survey on a shared link.
export async function POST(req: Request) {
  const body = z
    .object({
      shareToken: z.string().max(64),
      viewerId: z.string().max(64).nullable().optional(),
      weekly: z.enum(["yes", "maybe", "no"]).nullable().optional(),
      payFor: z.string().max(1000).nullable().optional(),
    })
    .safeParse(await req.json().catch(() => null));
  if (!body.success || !db) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const [link] = await db.select().from(schema.shareLinks).where(eq(schema.shareLinks.token, body.data.shareToken)).limit(1);
  if (!link) return NextResponse.json({ error: "unknown link" }, { status: 404 });
  const [a] = await db.select().from(schema.analyses).where(eq(schema.analyses.id, link.brandId)).limit(1);
  await db.insert(schema.feedback).values({
    shareToken: link.token,
    brandId: link.brandId,
    category: (a?.data as Analysis | undefined)?.llm?.brandCategory ?? null,
    viewerId: body.data.viewerId ?? null,
    weekly: body.data.weekly ?? null,
    payFor: body.data.payFor?.trim() || null,
  });
  return NextResponse.json({ ok: true });
}
