import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

// Returns a stored TRIBE v2 result for this exact script, or 404 so the client calls the worker.
export async function POST(req: Request) {
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  if (!text || !db) return NextResponse.json({ error: "not found" }, { status: 404 });
  const hash = createHash("sha256").update(text).digest("hex");
  const rows = await db.select().from(schema.brainResults).where(eq(schema.brainResults.textHash, hash)).limit(1);
  if (!rows.length) return NextResponse.json({ error: "not found" }, { status: 404 });
  return NextResponse.json(rows[0].result);
}
