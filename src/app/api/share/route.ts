import { NextResponse } from "next/server";
import { z } from "zod";
import { createShare } from "@/lib/share";

export async function POST(req: Request) {
  const body = z.object({ brandId: z.string().min(3).max(200) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  try {
    const token = await createShare(body.data.brandId);
    return NextResponse.json({ token, url: `${new URL(req.url).origin}/f/${token}` });
  } catch (e) {
    return NextResponse.json({ error: e instanceof Error ? e.message : "Couldn't make a link" }, { status: 500 });
  }
}
