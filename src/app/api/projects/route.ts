import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { analyseStatement } from "@/lib/projects/brief";
import { createProject } from "@/lib/projects/store";
import { LlmBusyError } from "@/lib/llm-provider";

export const maxDuration = 60;

const MAX_PDF = 4 * 1024 * 1024;

async function pdfText(file: File) {
  const { extractText, getDocumentProxy } = await import("unpdf");
  const pdf = await getDocumentProxy(new Uint8Array(await file.arrayBuffer()));
  const { text } = await extractText(pdf, { mergePages: true });
  return text as string;
}

export async function POST(req: Request) {
  try {
    const form = await req.formData();
    const clientName = String(form.get("clientName") ?? "").trim().slice(0, 120);
    let statement = String(form.get("statement") ?? "").trim();
    const file = form.get("file");
    if (file instanceof File && file.size) {
      if (file.size > MAX_PDF) return NextResponse.json({ error: "That file is over 4 MB. Paste the text instead." }, { status: 400 });
      const isPdf = file.name.toLowerCase().endsWith(".pdf");
      if (!isPdf && !/\.(txt|md)$/i.test(file.name)) return NextResponse.json({ error: "Upload a PDF or text file, or paste the text. Word files aren't supported yet." }, { status: 400 });
      const read = isPdf ? await pdfText(file).catch(() => "") : await file.text();
      if (!read.trim()) return NextResponse.json({ error: "No text could be read from that file. A scanned PDF has none, so paste the text instead." }, { status: 400 });
      statement = [statement, read.trim()].filter(Boolean).join("\n\n");
    }
    if (!clientName) return NextResponse.json({ error: "Add the client's name." }, { status: 400 });
    if (statement.length < 80) return NextResponse.json({ error: "Add the problem statement. It needs at least a couple of sentences to work from." }, { status: 400 });

    const { brief, questions } = await analyseStatement(clientName, statement);
    const jar = await cookies();
    const id = await createProject({ ownerId: jar.get("mc_viewer")?.value ?? null, clientName, statement: statement.slice(0, 30000), brief, questions, appId: null });
    return NextResponse.json({ id });
  } catch (e) {
    const busy = e instanceof LlmBusyError;
    console.error("project create failed", e);
    return NextResponse.json({ error: busy ? e.message : e instanceof Error ? e.message : "Something went wrong" }, { status: busy ? 429 : 500 });
  }
}
