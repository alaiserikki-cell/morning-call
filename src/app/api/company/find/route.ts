import { NextResponse } from "next/server";
import { findApps, parseStoreRef } from "@/lib/company/sources";

export const maxDuration = 30;

/** Turns a company name or store link into apps to pick from. */
export async function POST(req: Request) {
  const { q } = (await req.json()) as { q?: string };
  const input = (q ?? "").trim();
  if (!input) return NextResponse.json({ error: "Type a company name, or paste its Play Store or App Store link." }, { status: 400 });
  const ref = parseStoreRef(input);
  if (ref) return NextResponse.json({ kind: "app", id: ref });
  const apps = await findApps(input).catch(() => []);
  if (!apps.length) {
    return NextResponse.json({ error: "No app found for that name in India. Try adding what it does (\"Circle buy sell used\"), or paste its Play Store link." }, { status: 404 });
  }
  return NextResponse.json({ kind: "choices", apps });
}
