import { NextResponse } from "next/server";
import { z } from "zod";
import { db, schema } from "@/db";

import { ROLES } from "@/lib/card-constants";

// Optional name and role from a share-link viewer.
export async function POST(req: Request) {
  const body = z
    .object({
      viewerId: z.string().min(8).max(64),
      name: z.string().max(80).nullable().optional(),
      role: z.enum(ROLES).nullable().optional(),
      shareToken: z.string().max(64).nullable().optional(),
    })
    .safeParse(await req.json().catch(() => null));
  if (!body.success || !db) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const { viewerId, name, role, shareToken } = body.data;
  const row = { name: name?.trim() || null, role: role ?? null };
  await db.insert(schema.viewers).values({ id: viewerId, ...row, shareToken: shareToken ?? null }).onConflictDoUpdate({ target: schema.viewers.id, set: row });
  return NextResponse.json({ ok: true });
}
