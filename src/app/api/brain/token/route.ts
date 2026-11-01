import { NextResponse } from "next/server";
import { createHmac } from "node:crypto";

// Short-lived signed token so the browser can call the TRIBE worker directly
// (videos up to 50MB can't pass through a Vercel function, and brain checks can take minutes).
export async function POST() {
  const url = process.env.TRIBE_WORKER_URL;
  const secret = process.env.TRIBE_WORKER_SECRET;
  if (!url || !secret) return NextResponse.json({ error: "Brain check is not configured" }, { status: 503 });
  const exp = Math.floor(Date.now() / 1000) + 15 * 60;
  const sig = createHmac("sha256", secret).update(String(exp)).digest("hex");
  return NextResponse.json({ url: url.replace(/\/$/, ""), token: `${exp}.${sig}` });
}
