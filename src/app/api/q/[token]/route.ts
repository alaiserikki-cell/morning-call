import { NextResponse } from "next/server";
import { z } from "zod";
import { getByAnswerToken, saveAnswers } from "@/lib/projects/store";

const Body = z.object({ answers: z.array(z.object({ id: z.string().max(10), answer: z.string().max(8000) })).max(100) });

/** The client's link can only save answers to its own project's questions. */
export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const p = await getByAnswerToken(token);
  if (!p) return NextResponse.json({ error: "This link isn't valid." }, { status: 404 });
  const body = Body.safeParse(await req.json());
  if (!body.success) return NextResponse.json({ error: "Those answers couldn't be read." }, { status: 400 });
  // Blank boxes never wipe an answer the team already has.
  const { saved } = await saveAnswers(p, body.data.answers.filter((a) => a.answer.trim()), "client-link");
  return NextResponse.json({ saved });
}
