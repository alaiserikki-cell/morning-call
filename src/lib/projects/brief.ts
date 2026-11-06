// Problem statement -> checked facts and clarifying questions; answers -> updated hypotheses.
// The LLM never gets the last word on a fact: quotes must appear in the source text, and each
// hypothesis must cite something real, or it is dropped.
import { z } from "zod";
import { complete } from "@/lib/llm-provider";
import { allowedNumbers, safeJson, scrubNumbers, unban } from "@/lib/llm-utils";
import { getCompanyReport } from "@/lib/company/report";
import { evidenceOptions } from "@/lib/company/insights";
import type { Datasets, Project } from "./store";

// Scope and data, plus the four dimensions of JOJOLK-Brand/brand-diagnosis-analyzer (framework only).
export const DIMENSIONS = ["Scope", "Customer", "Product", "Brand", "Channel", "Communication", "Data and measurement"] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export type QuotedItem = { text: string; quote: string };
export type Brief = { summary: string; goals: QuotedItem[]; facts: QuotedItem[]; assumptions: string[]; deliverables: QuotedItem[]; droppedForNoQuote: number };
export type ProjectQuestion = { id: string; dimension: Dimension; question: string; why: string; assumption: string; priority: "must" | "should"; standard: boolean };

export const normalise = (s: string) => s.replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/[‐-―]/g, "-").replace(/\s+/g, " ").trim().toLowerCase();

/** True only when the quote really appears in the source text. */
export const quoteFound = (quote: string, source: string) => normalise(quote).length >= 8 && normalise(source).includes(normalise(quote));

const Quoted = z.object({ text: z.string().min(3), quote: z.string().min(3) });
const BriefOut = z.object({
  summary: z.string().default(""),
  goals: z.array(Quoted).default([]),
  facts: z.array(Quoted).default([]),
  deliverables: z.array(Quoted).default([]),
  assumptions: z.array(z.string()).default([]),
  questions: z.array(z.object({ dimension: z.enum(DIMENSIONS), question: z.string().min(10), why: z.string().min(5), assumption: z.string().default(""), priority: z.enum(["must", "should"]).default("should") })).default([]),
});

const STANDARD: Omit<ProjectQuestion, "id">[] = [
  { dimension: "Scope", question: "What decision will this work feed, who makes it, and by what date?", why: "It sets how much testing fits and who must agree.", assumption: "That there is time for the full plan.", priority: "must", standard: true },
  { dimension: "Data and measurement", question: "Which single metric decides whether this has worked?", why: "Different metrics can pick different winners.", assumption: "That everyone means the same thing by success.", priority: "must", standard: true },
  { dimension: "Data and measurement", question: "What customer, order and marketing data can you share, and does customer consent cover this use?", why: "It decides which hypotheses can be tested with real behaviour.", assumption: "That the data exists and can be used.", priority: "must", standard: true },
  { dimension: "Scope", question: "What has already been tried, and what happened?", why: "It avoids repeating work and shows what the team already believes.", assumption: "That this is a fresh start.", priority: "should", standard: true },
  { dimension: "Scope", question: "What can't change: budget, brand elements, channels, legal limits?", why: "It sets the limits of any recommendation.", assumption: "That every option is open.", priority: "should", standard: true },
];

const BRIEF_SYSTEM = `You are a senior marketing strategist preparing for a client engagement. Your job is to separate what the client actually said from what is being assumed.
Rules:
- Use only the problem statement. Do not use your own knowledge of the company or market.
- Every goal, fact and deliverable needs "quote": words copied exactly from the statement, character for character.
- Do not treat a claim as verified: a fact here only means the client stated it.
- Questions must be ones this statement leaves open, specific to it, and answerable by the client. Never ask something the statement already answers.
- Each question names the assumption it removes.
- Plain, direct English. Return only valid JSON.`;

export async function analyseStatement(clientName: string, statement: string): Promise<{ brief: Brief; questions: ProjectQuestion[] }> {
  const prompt = `CLIENT: ${clientName}

PROBLEM STATEMENT:
"""
${statement.slice(0, 30000)}
"""

These standard questions are already included, so do not repeat them:
${STANDARD.map((q) => `- ${q.question}`).join("\n")}

Return JSON:
{
  "summary": "two sentences: what the client wants and why now",
  "goals": [ { "text": "the goal in plain words", "quote": "exact words from the statement" } ],
  "facts": [ { "text": "something the client states as true", "quote": "exact words" } ],
  "deliverables": [ { "text": "what they expect to receive", "quote": "exact words" } ],
  "assumptions": [ "something the statement assumes but does not establish" ],
  "questions": [ { "dimension": one of ${JSON.stringify(DIMENSIONS)}, "question": "...", "why": "what the answer changes", "assumption": "the assumption it removes", "priority": "must" or "should" } ]
}
Give twelve to eighteen questions, spread across the dimensions, with at most six marked "must".`;

  const text = await complete(BRIEF_SYSTEM, [{ role: "user", content: prompt }], { purpose: "project-brief", json: true, accept: (t) => BriefOut.safeParse(safeJson(t)).success });
  const parsed = BriefOut.safeParse(safeJson(text));
  if (!parsed.success) throw new Error("The AI's reply couldn't be read. Try again.");
  const d = parsed.data;
  let dropped = 0;
  const check = (items: QuotedItem[]) =>
    items.filter((i) => {
      const ok = quoteFound(i.quote, statement);
      if (!ok) dropped++;
      return ok;
    });
  const brief: Brief = { summary: unban(d.summary), goals: check(d.goals), facts: check(d.facts), deliverables: check(d.deliverables), assumptions: d.assumptions.map(unban), droppedForNoQuote: dropped };
  const merged = [...d.questions.map((q) => ({ ...q, question: unban(q.question), why: unban(q.why), assumption: unban(q.assumption), standard: false })), ...STANDARD];
  const rank = (q: { priority: string }) => (q.priority === "must" ? 0 : 1);
  const questions = merged.sort((a, b) => rank(a) - rank(b) || DIMENSIONS.indexOf(a.dimension) - DIMENSIONS.indexOf(b.dimension)).map((q, i) => ({ ...q, id: `Q${i + 1}` }));
  return { brief, questions };
}

const MapOut = z.object({ answers: z.array(z.object({ id: z.string(), quote: z.string() })).default([]) });

/** Matches a free-form reply (like an email) to questions. Only exact quotes survive, so nothing is put in the client's mouth. */
export async function mapFreeText(questions: ProjectQuestion[], reply: string) {
  const system = `You match a client's written reply to a list of questions. For each question the reply really answers, copy the exact words of the answer from the reply, character for character. Skip questions the reply does not answer. Never rephrase or infer. Return only valid JSON.`;
  const prompt = `QUESTIONS:\n${questions.map((q) => `${q.id}: ${q.question}`).join("\n")}\n\nREPLY:\n"""\n${reply.slice(0, 30000)}\n"""\n\nReturn JSON: { "answers": [ { "id": "Q1", "quote": "exact words from the reply" } ] }`;
  const text = await complete(system, [{ role: "user", content: prompt }], { purpose: "project-answers", json: true, accept: (t) => MapOut.safeParse(safeJson(t)).success });
  const parsed = MapOut.safeParse(safeJson(text));
  if (!parsed.success) throw new Error("The AI's reply couldn't be read. Try again.");
  const known = new Set(questions.map((q) => q.id));
  const good = parsed.data.answers.filter((a) => known.has(a.id) && quoteFound(a.quote, reply));
  return { answers: good.map((a) => ({ id: a.id, answer: a.quote })), rejected: parsed.data.answers.length - good.length };
}

/** "Q3: yes", "3. yes" or "3) yes" blocks, for replies that follow the numbering. */
export function parseNumberedReply(text: string) {
  const out: { id: string; answer: string }[] = [];
  const re = /^\s*(?:Q\s*)?(\d{1,3})\s*[:.)\-]\s+/gim;
  const hits = [...text.matchAll(re)];
  hits.forEach((m, i) => {
    const start = m.index + m[0].length;
    const end = hits[i + 1]?.index ?? text.length;
    const answer = text.slice(start, end).trim();
    if (answer) out.push({ id: `Q${Number(m[1])}`, answer });
  });
  return out;
}

export type BasisItem = { ref: string; kind: "Client answer" | "Client's brief" | "Measured public data" | "Client's data"; text: string };
export type ProjectHypothesis = { statement: string; dimension: string; basis: BasisItem[]; test: string; decision: string; onlyAssumption: boolean };
export type DiagnosisRow = { dimension: string; status: string; finding: string; basis: BasisItem[] };
export type ProjectInsights = { generatedAt: string; answeredCount: number; totalQuestions: number; diagnosis: DiagnosisRow[]; hypotheses: ProjectHypothesis[]; stillAssumed: { id: string; question: string; assumption: string }[]; usedCompanyData: boolean; usedClientData: string[] };

const InsightsOut = z.object({
  diagnosis: z.array(z.object({ dimension: z.string(), status: z.string().default("Unknown"), finding: z.string(), basis: z.array(z.string()).default([]) })).default([]),
  hypotheses: z.array(z.object({ statement: z.string().min(10), dimension: z.string().default(""), basis: z.array(z.string()).default([]), test: z.string().min(10), decision: z.string().min(10) })).default([]),
});

function dataFacts(d: Datasets) {
  const facts: { ref: string; text: string }[] = [];
  if (d.rfm) {
    facts.push({ ref: "D:rfm", text: `${d.rfm.customers} customers, ${d.rfm.orders} orders, ${d.rfm.repeatRate}% bought more than once` });
    (d.rfm.segments as { name: string; share: number; revenueShare: number }[]).forEach((s, i) => facts.push({ ref: `D:rfm${i}`, text: `RFM segment ${s.name}: ${s.share}% of customers, ${s.revenueShare}% of revenue` }));
  }
  if (d.funnel) {
    facts.push({ ref: "D:funnel", text: `${d.funnel.totalLeads} leads, ${d.funnel.totalWins} wins, ${d.funnel.overallRate}% overall` });
    (d.funnel.channels as { channel: string; leads: number; rate: number; vsBest: string }[]).forEach((c, i) => facts.push({ ref: `D:ch${i}`, text: `Channel ${c.channel}: ${c.rate}% of ${c.leads} leads (${c.vsBest})` }));
  }
  (d.abTests ?? []).forEach((t, i) => facts.push({ ref: `D:ab${i}`, text: `A/B test ${t.name}: A ${t.aRate}%, B ${t.bRate}%. ${t.verdict}` }));
  return facts;
}

export async function writeProjectInsights(p: Project): Promise<ProjectInsights> {
  const qById = new Map(p.questions.map((q) => [q.id, q]));
  const refs = new Map<string, BasisItem>();
  p.answers.forEach((a) => {
    const q = qById.get(a.questionId);
    if (q) refs.set(a.questionId, { ref: a.questionId, kind: "Client answer", text: `${q.question} "${a.answer.length > 240 ? `${a.answer.slice(0, 240)}…` : a.answer}"` });
  });
  [...p.brief.facts, ...p.brief.goals].forEach((f, i) => refs.set(`B${i + 1}`, { ref: `B${i + 1}`, kind: "Client's brief", text: `"${f.quote}"` }));

  let usedCompany = false;
  if (p.appId) {
    const report = await getCompanyReport(p.appId, {}).catch(() => null);
    if (report) {
      usedCompany = true;
      evidenceOptions(report.findings, report.youtube).forEach((e) => refs.set(`E:${e.key}`, { ref: `E:${e.key}`, kind: "Measured public data", text: e.text }));
    }
  }
  const client = dataFacts(p.datasets);
  client.forEach((f) => refs.set(f.ref, { ref: f.ref, kind: "Client's data", text: f.text }));

  const answered = new Set(p.answers.map((a) => a.questionId));
  const open = p.questions.filter((q) => !answered.has(q.id));
  const system = `You are a senior marketing strategist. Build on evidence only.
Rules:
- Use only the data below, never your own knowledge of the company.
- A client's answer or brief is what the client said, not proof. Measured data and client data are stronger.
- Every hypothesis and diagnosis row cites refs from EVIDENCE. If a dimension has no evidence, set status to "Unknown" and say what is missing.
- A hypothesis is unproven: word it with "may". Do not write numerals; the app shows the numbers.
- Tests must use the client's data, interviews, surveys or live organic experiments. Decisions say what happens under each outcome, with the threshold agreed before the test.
- Do not contradict a client's answer. If evidence conflicts with it, make that conflict a hypothesis to test.
- Plain, direct English. Return only valid JSON.`;
  const prompt = `CLIENT: ${p.clientName}
PROBLEM: ${p.brief.summary}

EVIDENCE:
${[...refs.values()].map((r) => `${r.ref} [${r.kind}]: ${r.text}`).join("\n")}

QUESTIONS STILL OPEN (do not assume answers):
${open.map((q) => `- ${q.question}`).join("\n") || "none"}

Return JSON:
{
  "diagnosis": [ { "dimension": "Product" | "Brand" | "Channel" | "Communication", "status": "Strength" | "Weakness" | "Mixed" | "Unknown", "finding": "one sentence", "basis": ["ref"] } ],
  "hypotheses": [ { "statement": "one testable sentence", "dimension": "Customer, Product, Brand, Channel or Communication", "basis": ["ref"], "test": "one sentence", "decision": "one sentence" } ]
}
Give one diagnosis row per dimension and six to ten hypotheses.`;
  const allowed = allowedNumbers(prompt);
  const clean = (s: string) => unban(scrubNumbers(s, allowed));
  const text = await complete(system, [{ role: "user", content: prompt }], { purpose: "project-insights", json: true, accept: (t) => InsightsOut.safeParse(safeJson(t)).success });
  const parsed = InsightsOut.safeParse(safeJson(text));
  if (!parsed.success) throw new Error("The AI's reply couldn't be read. Try again.");
  const toBasis = (keys: string[]) => keys.map((k) => refs.get(k)).filter((x): x is BasisItem => !!x);

  return {
    generatedAt: new Date().toISOString(),
    answeredCount: answered.size,
    totalQuestions: p.questions.length,
    diagnosis: parsed.data.diagnosis.map((d) => {
      const basis = toBasis(d.basis);
      // A verdict without real evidence behind it isn't allowed to stand.
      return basis.length ? { dimension: d.dimension, status: d.status, finding: clean(d.finding), basis } : { dimension: d.dimension, status: "Unknown", finding: "No evidence yet.", basis: [] };
    }),
    hypotheses: parsed.data.hypotheses
      .map((h) => {
        const basis = toBasis(h.basis);
        return { statement: clean(h.statement), dimension: h.dimension, basis, test: clean(h.test), decision: clean(h.decision), onlyAssumption: basis.every((b) => b.kind === "Client's brief") };
      })
      .filter((h) => h.basis.length && h.statement && h.test && h.decision),
    stillAssumed: open.filter((q) => q.priority === "must").map((q) => ({ id: q.id, question: q.question, assumption: q.assumption })),
    usedCompanyData: usedCompany,
    usedClientData: [...(p.datasets.rfm ? ["customer segments"] : []), ...(p.datasets.funnel ? ["channel funnel"] : []), ...(p.datasets.abTests?.length ? ["A/B tests"] : [])],
  };
}
