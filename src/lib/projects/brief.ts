// Problem statement -> checked facts and clarifying questions; answers -> updated hypotheses.
// The LLM never gets the last word on a fact: quotes must appear in the source text, and each
// hypothesis must cite something real, or it is dropped.
import { z } from "zod";
import { complete } from "@/lib/llm-provider";
import { allowedNumbers, safeJson, scrubNumbers, unban } from "@/lib/llm-utils";
import { getCompanyReport } from "@/lib/company/report";
import { evidenceOptions } from "@/lib/company/insights";
import { BANK, QUESTION_RULES, claimQuestions, repeatsBank, weakness } from "./question-bank";
import type { Datasets, Project } from "./store";

// Scope and data, plus the four dimensions of JOJOLK-Brand/brand-diagnosis-analyzer (framework only).
export const DIMENSIONS = ["Scope", "Customer", "Product", "Brand", "Channel", "Communication", "Data and measurement"] as const;
export type Dimension = (typeof DIMENSIONS)[number];

export type QuotedItem = { text: string; quote: string };
export type Brief = { summary: string; goals: QuotedItem[]; facts: QuotedItem[]; assumptions: string[]; deliverables: QuotedItem[]; droppedForNoQuote: number; readChars?: number };

// A small local model has far less room than a cloud one, so private mode reads less at once.
const IS_PRIVATE = process.env.MC_PRIVATE === "1";
const MAX_INPUT = IS_PRIVATE ? 12000 : 30000;
export type ProjectQuestion = { id: string; dimension: Dimension; question: string; why: string; assumption: string; priority: "must" | "should"; standard: boolean; followUp?: string; listenFor?: string };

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
  questions: z.array(z.object({ dimension: z.enum(DIMENSIONS).catch("Scope"), question: z.string().min(10), why: z.string().min(5), assumption: z.string().default(""), priority: z.enum(["must", "should"]).catch("should") })).default([]),
});

const BRIEF_SYSTEM = `You are a senior marketing strategist preparing for a client engagement. Your job is to separate what the client actually said from what is being assumed.
Rules:
- Use only the problem statement. Do not use your own knowledge of the company or market.
- Every goal, fact and deliverable needs "quote": words copied exactly from the statement, character for character.
- Do not treat a claim as verified: a fact here only means the client stated it.
- Questions must be ones this statement leaves open, specific to it, and answerable by the client. Never ask something the statement already answers.
- Each question names the assumption it removes.
${QUESTION_RULES}
- Plain, direct English. Return only valid JSON.`;

const MAX_QUESTIONS = 20;

/** The whole sentence around a quote, so a question doesn't quote a fragment. Falls back to the quote. */
function fullSentence(quote: string, source: string) {
  const at = source.toLowerCase().indexOf(quote.trim().toLowerCase());
  if (at < 0) return quote;
  const before = source.slice(0, at);
  const start = Math.max(before.lastIndexOf(". "), before.lastIndexOf("\n"));
  const rest = source.slice(at + quote.trim().length - 1);
  const stop = rest.search(/[.!?](\s|$)|\n/);
  const sentence = source.slice(start < 0 ? 0 : start + 1, stop < 0 ? source.length : at + quote.trim().length - 1 + stop + 1).trim();
  return sentence.length <= 220 ? sentence : quote;
}

export async function analyseStatement(clientName: string, statement: string): Promise<{ brief: Brief; questions: ProjectQuestion[] }> {
  const prompt = `CLIENT: ${clientName}

PROBLEM STATEMENT:
"""
${statement.slice(0, MAX_INPUT)}
"""

These core questions are already included, so do not repeat them:
${BANK.map((q) => `- ${q.question}`).join("\n")}

Return JSON:
{
  "summary": "two sentences: what the client wants and why now",
  "goals": [ { "text": "the goal in plain words", "quote": "exact words from the statement" } ],
  "facts": [ { "text": "something the client states as true", "quote": "exact words" } ],
  "deliverables": [ { "text": "what they expect to receive", "quote": "exact words" } ],
  "assumptions": [ "something the statement assumes but does not establish" ],
  "questions": [ { "dimension": one of ${JSON.stringify(DIMENSIONS)}, "question": "...", "why": "what the answer changes", "assumption": "the assumption it removes", "priority": "must" or "should" } ]
}
Give ${IS_PRIVATE ? "three to four" : "five to six"} questions that only this client's situation raises.`;

  const text = await complete(BRIEF_SYSTEM, [{ role: "user", content: prompt }], { purpose: "project-brief", json: true, schema: z.toJSONSchema(BriefOut, { io: "output" }), accept: (t) => BriefOut.safeParse(safeJson(t)).success });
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
  const brief: Brief = { summary: unban(d.summary), goals: check(d.goals), facts: check(d.facts), deliverables: check(d.deliverables), assumptions: d.assumptions.map(unban), droppedForNoQuote: dropped, ...(statement.length > MAX_INPUT ? { readChars: MAX_INPUT } : {}) };
  // Tailored questions must pass the same bar as the core ones, or they aren't sent.
  const tailored = d.questions.filter((q) => !weakness(q.question) && !repeatsBank(q.question)).slice(0, 5).map((q) => ({ ...q, question: unban(q.question), why: unban(q.why), assumption: unban(q.assumption), standard: false }));
  const whole = (i: QuotedItem) => ({ ...i, quote: fullSentence(i.quote, statement) });
  const merged = [...claimQuestions(brief.facts.map(whole), brief.goals.map(whole)), ...tailored, ...BANK];
  const rank = (q: { priority: string }) => (q.priority === "must" ? 0 : 1);
  // Long questionnaires go unanswered, so the optional ones make way when the list runs long.
  const questions = merged.sort((a, b) => rank(a) - rank(b) || DIMENSIONS.indexOf(a.dimension) - DIMENSIONS.indexOf(b.dimension)).slice(0, MAX_QUESTIONS).map((q, i) => ({ ...q, id: `Q${i + 1}` }));
  return { brief, questions };
}

const MapOut = z.object({ answers: z.array(z.object({ id: z.string(), quote: z.string() })).default([]) });

/** Matches a free-form reply (like an email) to questions. Only exact quotes survive, so nothing is put in the client's mouth. */
export async function mapFreeText(questions: ProjectQuestion[], reply: string) {
  const system = `You match a client's written reply to a list of questions. Most replies answer at least one question, even indirectly in their own words, so look carefully before returning nothing. For each question the reply really answers, copy the exact words of the answer from the reply, character for character. Skip questions the reply does not answer. Never rephrase or infer. Return only valid JSON.`;
  const prompt = `QUESTIONS:\n${questions.map((q) => `${q.id}: ${q.question}`).join("\n")}\n\nREPLY:\n"""\n${reply.slice(0, MAX_INPUT)}\n"""\n\nReturn JSON: { "answers": [ { "id": "Q1", "quote": "exact words from the reply" } ] }`;
  const text = await complete(system, [{ role: "user", content: prompt }], { purpose: "project-answers", json: true, schema: { type: "object", required: ["answers"], properties: { answers: { type: "array", items: { type: "object", required: ["id", "quote"], properties: { id: { type: "string", enum: questions.map((q) => q.id) }, quote: { type: "string" } } } } } }, accept: (t) => MapOut.safeParse(safeJson(t)).success });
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

/** Makes a model cite real refs: citing nothing, or something that doesn't exist, doesn't fit the schema. */
function insightsSchema(refs: string[]) {
  const basis = { type: "array", minItems: 1, items: refs.length ? { type: "string", enum: refs } : { type: "string" } };
  const text = { type: "string" };
  return {
    type: "object",
    required: ["diagnosis", "hypotheses"],
    properties: {
      diagnosis: { type: "array", items: { type: "object", required: ["dimension", "status", "finding", "basis"], properties: { dimension: { type: "string", enum: ["Product", "Brand", "Channel", "Communication"] }, status: { type: "string", enum: ["Strength", "Weakness", "Mixed", "Unknown"] }, finding: text, basis: { ...basis, minItems: 0 } } } },
      hypotheses: { type: "array", minItems: 1, items: { type: "object", required: ["statement", "dimension", "basis", "test", "decision"], properties: { statement: text, dimension: text, basis, test: text, decision: text } } },
    },
  };
}

const DEFAULT_DECISION = "Agree the threshold before the test, then act on the result.";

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
- A hypothesis is unproven: start its claim with "may", for example "Delivery delays may drive cancellations". Never use "will".
- Do not write numerals or thresholds in any text, and never invent targets. The app shows the numbers.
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
Give one diagnosis row per dimension and ${IS_PRIVATE ? "four to six" : "six to ten"} hypotheses.`;
  const allowed = allowedNumbers(prompt);
  const clean = (s: string) => unban(scrubNumbers(s, allowed));
  const text = await complete(system, [{ role: "user", content: prompt }], { purpose: "project-insights", json: true, schema: insightsSchema([...refs.keys()]), accept: (t) => InsightsOut.safeParse(safeJson(t)).success });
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
        return { statement: clean(h.statement), dimension: h.dimension, basis, test: clean(h.test), decision: clean(h.decision) || DEFAULT_DECISION, onlyAssumption: basis.every((b) => b.kind === "Client's brief") };
      })
      .filter((h) => h.basis.length && h.statement && h.test),
    stillAssumed: open.filter((q) => q.priority === "must").map((q) => ({ id: q.id, question: q.question, assumption: q.assumption })),
    usedCompanyData: usedCompany,
    usedClientData: [...(p.datasets.rfm ? ["customer segments"] : []), ...(p.datasets.funnel ? ["channel funnel"] : []), ...(p.datasets.abTests?.length ? ["A/B tests"] : [])],
  };
}
