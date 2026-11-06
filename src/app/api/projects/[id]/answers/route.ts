import { NextResponse } from "next/server";
import { z } from "zod";
import { getProject, saveAnswers } from "@/lib/projects/store";
import { mapFreeText, normalise, parseNumberedReply } from "@/lib/projects/brief";
import { parseCsv } from "@/lib/projects/tools";
import { LlmBusyError } from "@/lib/llm-provider";

export const maxDuration = 60;

const Body = z.union([
  z.object({ kind: z.literal("typed"), id: z.string(), answer: z.string().max(8000) }),
  z.object({ kind: z.literal("csv"), text: z.string().max(500000) }),
  z.object({ kind: z.literal("text"), text: z.string().max(30000) }),
]);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getProject(id);
  if (!p) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  const body = Body.safeParse(await req.json());
  if (!body.success) return NextResponse.json({ error: "That import couldn't be read." }, { status: 400 });
  const b = body.data;

  try {
    if (b.kind === "typed") {
      await saveAnswers(p, [{ id: b.id, answer: b.answer }], "typed");
      return NextResponse.json({ ok: true });
    }

    if (b.kind === "csv") {
      const rows = parseCsv(b.text);
      const head = (rows[0] ?? []).map((h) => h.trim().toLowerCase());
      const aCol = head.findIndex((h) => h === "answer" || h === "response" || h.includes("answer"));
      const idCol = head.findIndex((h) => h === "id" || h === "no" || h === "#");
      const qCol = head.findIndex((h) => h === "question" || h.includes("question"));
      if (aCol < 0 || (idCol < 0 && qCol < 0)) return NextResponse.json({ error: "The file needs an \"answer\" column, plus an \"id\" or \"question\" column. Use the questions CSV you downloaded from this page." }, { status: 400 });
      const byText = new Map(p.questions.map((q) => [normalise(q.question), q.id]));
      const known = new Set(p.questions.map((q) => q.id));
      const items: { id: string; answer: string }[] = [];
      let unmatched = 0;
      for (const r of rows.slice(1)) {
        const answer = (r[aCol] ?? "").trim();
        if (!answer) continue;
        const rawId = idCol >= 0 ? (r[idCol] ?? "").trim().toUpperCase() : "";
        const qid = known.has(rawId) ? rawId : known.has(`Q${rawId}`) ? `Q${rawId}` : qCol >= 0 ? byText.get(normalise(r[qCol] ?? "")) : undefined;
        if (qid) items.push({ id: qid, answer });
        else unmatched++;
      }
      const { saved } = await saveAnswers(p, items, "csv");
      return NextResponse.json({ saved, unmatched, method: "csv", answers: (await getProject(id))?.answers });
    }

    // Pasted reply: use its numbering when it has one, otherwise match it with exact quotes only.
    const known = new Set(p.questions.map((q) => q.id));
    const numbered = parseNumberedReply(b.text).filter((a) => known.has(a.id));
    if (numbered.length) {
      const { saved } = await saveAnswers(p, numbered, "pasted-text");
      return NextResponse.json({ saved, unmatched: 0, method: "numbers", answers: (await getProject(id))?.answers });
    }
    const { answers, rejected } = await mapFreeText(p.questions, b.text);
    // An AI match is a suggestion, so it only fills empty questions and never replaces an answer we already have.
    const existing = new Set(p.answers.map((a) => a.questionId));
    const fresh = answers.filter((a) => !existing.has(a.id));
    const { saved } = await saveAnswers(p, fresh, "pasted-text");
    return NextResponse.json({ saved, unmatched: rejected, kept: answers.length - fresh.length, method: "ai-quotes", answers: (await getProject(id))?.answers });
  } catch (e) {
    const busy = e instanceof LlmBusyError;
    return NextResponse.json({ error: busy ? e.message : "The import failed. Try again." }, { status: busy ? 429 : 500 });
  }
}
