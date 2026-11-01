import { asc } from "drizzle-orm";
import { db, schema } from "@/db";

export const dynamic = "force-dynamic";

const cell = (v: unknown) => {
  const s = v == null ? "" : v instanceof Date ? v.toISOString() : typeof v === "object" ? JSON.stringify(v) : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

// CSV download of card_events or feedback.
export async function GET(req: Request) {
  const table = new URL(req.url).searchParams.get("table");
  if (!db || (table !== "card_events" && table !== "feedback")) return new Response("table must be card_events or feedback", { status: 400 });
  const rows: Record<string, unknown>[] =
    table === "card_events"
      ? await db.select().from(schema.cardEvents).orderBy(asc(schema.cardEvents.id))
      : await db.select().from(schema.feedback).orderBy(asc(schema.feedback.id));
  const cols = rows[0] ? Object.keys(rows[0]) : [];
  const csv = [cols.join(","), ...rows.map((r) => cols.map((c) => cell(r[c])).join(","))].join("\n");
  return new Response(csv, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${table}.csv"` } });
}
