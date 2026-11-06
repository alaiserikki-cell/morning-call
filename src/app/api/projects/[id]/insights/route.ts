import { NextResponse } from "next/server";
import { getProject, updateProject } from "@/lib/projects/store";
import { writeProjectInsights } from "@/lib/projects/brief";
import { LlmBusyError } from "@/lib/llm-provider";

export const maxDuration = 60;

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getProject(id);
  if (!p) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  try {
    const insights = await writeProjectInsights(p);
    await updateProject(id, { insights });
    return NextResponse.json({ insights });
  } catch (e) {
    console.error("project insights failed", e);
    const busy = e instanceof LlmBusyError;
    return NextResponse.json({ error: busy ? e.message : "Hypotheses couldn't be written. Try again." }, { status: busy ? 429 : 500 });
  }
}
