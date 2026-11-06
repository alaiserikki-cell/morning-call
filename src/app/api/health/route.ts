import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db, schema } from "@/db";

export const dynamic = "force-dynamic";

// 200 whenever the app is up; DB status and today's LLM calls (India time) are reported, not fatal.
export async function GET() {
  let dbStatus: "ok" | "error" | "not configured" = "not configured";
  let llmCallsToday: number | null = null;
  if (db) {
    try {
      const [row] = await db
        .select({ n: sql<number>`count(*)::int` })
        .from(schema.llmLog)
        .where(sql`(${schema.llmLog.createdAt} at time zone 'Asia/Kolkata')::date = (now() at time zone 'Asia/Kolkata')::date`);
      llmCallsToday = row.n;
      dbStatus = "ok";
    } catch (e) {
      console.error("health db check failed", e);
      dbStatus = "error";
    }
  }
  return NextResponse.json({ ok: true, db: dbStatus, llmCallsToday, model: process.env.LLM_MODEL ?? null, private: process.env.MC_PRIVATE === "1" });
}
