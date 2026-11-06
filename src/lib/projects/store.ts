import { randomBytes } from "node:crypto";
import { and, desc, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/db";
import type { Brief, ProjectInsights, ProjectQuestion } from "./brief";

export type AnswerSource = "typed" | "client-link" | "csv" | "pasted-text";
export type Answer = { questionId: string; answer: string; source: string; updatedAt: string };

export type Datasets = {
  rfm?: { fileRows: number; customers: number; orders: number; repeatRate: number; segments: unknown[]; clusters: unknown[] | null; savedAt: string };
  funnel?: { totalLeads: number; totalWins: number; overallRate: number; channels: unknown[]; savedAt: string };
  abTests?: { name: string; aN: number; aX: number; bN: number; bX: number; aRate: number; bRate: number; p: number | null; verdict: string; savedAt: string }[];
};

export type Project = {
  id: string;
  clientName: string;
  statement: string;
  brief: Brief;
  questions: ProjectQuestion[];
  answerToken: string;
  appId: string | null;
  datasets: Datasets;
  insights: ProjectInsights | null;
  createdAt: string;
  answers: Answer[];
};

const token = () => randomBytes(18).toString("base64url");
const need = () => {
  if (!db) throw new Error("Projects need the database, which isn't configured.");
  return db;
};

export async function createProject(input: { ownerId: string | null; clientName: string; statement: string; brief: Brief; questions: ProjectQuestion[]; appId: string | null }) {
  const id = token();
  await need().insert(schema.clientProjects).values({ id, ownerId: input.ownerId, clientName: input.clientName, statement: input.statement, brief: input.brief, questions: input.questions, answerToken: token(), appId: input.appId });
  return id;
}

async function answersOf(id: string): Promise<Answer[]> {
  const rows = await need().select().from(schema.clientAnswers).where(eq(schema.clientAnswers.projectId, id));
  return rows.map((a) => ({ questionId: a.questionId, answer: a.answer, source: a.source, updatedAt: a.updatedAt.toISOString() }));
}

function toProject(r: typeof schema.clientProjects.$inferSelect, answers: Answer[]): Project {
  return {
    id: r.id,
    clientName: r.clientName,
    statement: r.statement,
    brief: r.brief as Brief,
    questions: r.questions as ProjectQuestion[],
    answerToken: r.answerToken,
    appId: r.appId,
    datasets: r.datasets as Datasets,
    insights: (r.insights as ProjectInsights | null) ?? null,
    createdAt: r.createdAt.toISOString(),
    answers,
  };
}

export async function getProject(id: string) {
  const [r] = await need().select().from(schema.clientProjects).where(eq(schema.clientProjects.id, id)).limit(1);
  return r ? toProject(r, await answersOf(r.id)) : null;
}

export async function getByAnswerToken(tok: string) {
  const [r] = await need().select().from(schema.clientProjects).where(eq(schema.clientProjects.answerToken, tok)).limit(1);
  return r ? toProject(r, await answersOf(r.id)) : null;
}

export async function listProjects(ownerId: string) {
  const rows = await need()
    .select({ id: schema.clientProjects.id, clientName: schema.clientProjects.clientName, createdAt: schema.clientProjects.createdAt, questions: schema.clientProjects.questions })
    .from(schema.clientProjects)
    .where(eq(schema.clientProjects.ownerId, ownerId))
    .orderBy(desc(schema.clientProjects.createdAt))
    .limit(50);
  const ids = rows.map((r) => r.id);
  const answered = ids.length ? await need().select({ projectId: schema.clientAnswers.projectId }).from(schema.clientAnswers).where(inArray(schema.clientAnswers.projectId, ids)) : [];
  return rows.map((r) => ({ id: r.id, clientName: r.clientName, createdAt: r.createdAt.toISOString(), total: (r.questions as unknown[]).length, answered: answered.filter((a) => a.projectId === r.id).length }));
}

/** Saves answers for known question ids. An empty answer removes it. */
export async function saveAnswers(project: Pick<Project, "id" | "questions">, items: { id: string; answer: string }[], source: AnswerSource) {
  const known = new Set(project.questions.map((q) => q.id));
  let saved = 0;
  let removed = 0;
  for (const it of items) {
    if (!known.has(it.id)) continue;
    const answer = it.answer.trim().slice(0, 8000);
    if (!answer) {
      await need().delete(schema.clientAnswers).where(and(eq(schema.clientAnswers.projectId, project.id), eq(schema.clientAnswers.questionId, it.id)));
      removed++;
      continue;
    }
    await need()
      .insert(schema.clientAnswers)
      .values({ projectId: project.id, questionId: it.id, answer, source })
      .onConflictDoUpdate({ target: [schema.clientAnswers.projectId, schema.clientAnswers.questionId], set: { answer, source, updatedAt: new Date() } });
    saved++;
  }
  return { saved, removed };
}

/** Removes the project and every answer. */
export async function deleteProject(id: string) {
  await need().delete(schema.clientAnswers).where(eq(schema.clientAnswers.projectId, id));
  await need().delete(schema.clientProjects).where(eq(schema.clientProjects.id, id));
  // A plain delete leaves the old text inside the local database file until it's rewritten.
  if (process.env.MC_PRIVATE === "1") {
    await need().execute(sql`VACUUM FULL client_answers`);
    await need().execute(sql`VACUUM FULL client_projects`);
    await need().execute(sql`CHECKPOINT`);
  }
}

export async function updateProject(id: string, patch: Partial<{ appId: string | null; datasets: Datasets; insights: ProjectInsights }>) {
  await need().update(schema.clientProjects).set({ ...patch, updatedAt: new Date() }).where(eq(schema.clientProjects.id, id));
}
