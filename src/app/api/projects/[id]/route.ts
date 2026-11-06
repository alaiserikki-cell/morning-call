import { NextResponse } from "next/server";
import { z } from "zod";
import { deleteProject, getProject, updateProject } from "@/lib/projects/store";
import { parseStoreRef } from "@/lib/company/sources";

const Patch = z.object({
  appId: z.string().max(200).nullable().optional(),
  // Aggregates only. Raw customer files are processed in the browser and never sent.
  rfm: z.object({ fileRows: z.number(), customers: z.number(), orders: z.number(), repeatRate: z.number(), segments: z.array(z.any()).max(10), clusters: z.array(z.any()).max(10).nullable() }).optional(),
  funnel: z.object({ totalLeads: z.number(), totalWins: z.number(), overallRate: z.number(), channels: z.array(z.any()).max(30) }).optional(),
  abTest: z.object({ name: z.string().max(120), aN: z.number(), aX: z.number(), bN: z.number(), bX: z.number(), aRate: z.number(), bRate: z.number(), p: z.number().nullable(), verdict: z.string().max(200) }).optional(),
  clear: z.enum(["rfm", "funnel", "abTests"]).optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getProject(id);
  if (!p) return NextResponse.json({ error: "Project not found." }, { status: 404 });
  const body = Patch.safeParse(await req.json());
  if (!body.success) return NextResponse.json({ error: "That data couldn't be read." }, { status: 400 });
  const b = body.data;
  const savedAt = new Date().toISOString();
  const datasets = { ...p.datasets };
  if (b.rfm) datasets.rfm = { ...b.rfm, savedAt };
  if (b.funnel) datasets.funnel = { ...b.funnel, savedAt };
  if (b.abTest) datasets.abTests = [...(datasets.abTests ?? []), { ...b.abTest, savedAt }].slice(-20);
  if (b.clear) delete datasets[b.clear];

  let appId = p.appId;
  if (b.appId !== undefined) appId = b.appId ? (parseStoreRef(b.appId) ?? b.appId) : null;
  await updateProject(id, { datasets, appId });
  return NextResponse.json({ datasets, appId });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await deleteProject(id);
  return NextResponse.json({ ok: true });
}
