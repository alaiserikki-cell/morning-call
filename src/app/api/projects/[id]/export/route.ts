import { getProject } from "@/lib/projects/store";
import { csvCell } from "@/lib/projects/tools";

const fileName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "client";

/** ?as=csv gives the questions to send out; otherwise the whole project as Markdown. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getProject(id);
  if (!p) return new Response("Not found", { status: 404 });
  const answer = (qid: string) => p.answers.find((a) => a.questionId === qid)?.answer ?? "";

  if (new URL(req.url).searchParams.get("as") === "csv") {
    const lines = [["id", "topic", "priority", "question", "follow-up", "why we ask", "answer"].join(",")];
    for (const q of p.questions) lines.push([q.id, q.dimension, q.priority, q.question, q.followUp ?? "", q.why, answer(q.id)].map(csvCell).join(","));
    return new Response(`﻿${lines.join("\r\n")}`, { headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="${fileName(p.clientName)}-questions.csv"` } });
  }

  const b = p.brief;
  const md: string[] = [`# ${p.clientName}: client brief`, "", b.summary, "", "## Goals (as stated by the client)"];
  b.goals.forEach((g) => md.push(`- ${g.text} ("${g.quote}")`));
  md.push("", "## Stated by the client, not verified");
  b.facts.forEach((f) => md.push(`- ${f.text} ("${f.quote}")`));
  md.push("", "## Assumptions to check");
  b.assumptions.forEach((a) => md.push(`- ${a}`));
  md.push("", "## Clarifying questions");
  for (const q of p.questions) {
    md.push(`**${q.id} (${q.dimension}${q.priority === "must" ? ", must answer" : ""}).** ${q.question}${q.followUp ? ` Then: ${q.followUp}` : ""}`, `Answer: ${answer(q.id) || "not answered"}`, "");
  }
  const i = p.insights;
  if (i) {
    md.push("## Diagnosis");
    i.diagnosis.forEach((d) => md.push(`- **${d.dimension}: ${d.status}.** ${d.finding}`));
    md.push("", "## Hypotheses (unproven)");
    i.hypotheses.forEach((h, n) => {
      md.push(`**H${n + 1}.** ${h.statement}`);
      h.basis.forEach((x) => md.push(`- ${x.kind}: ${x.text}`));
      md.push(`- Test: ${h.test}`, `- Decision: ${h.decision}`, "");
    });
    if (i.stillAssumed.length) {
      md.push("## Still assumed");
      i.stillAssumed.forEach((a) => md.push(`- ${a.id}: ${a.question}`));
    }
  }
  return new Response(md.join("\n"), { headers: { "content-type": "text/markdown; charset=utf-8", "content-disposition": `attachment; filename="${fileName(p.clientName)}-brief.md"` } });
}
