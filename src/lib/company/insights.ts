// Hypotheses and company-specific questions. The LLM writes words only: it may not state numbers,
// and each hypothesis must point at measured evidence keys, whose text the code fills in.
import { z } from "zod";
import { complete, LlmBusyError } from "@/lib/llm-provider";
import { allowedNumbers, safeJson, scrubNumbers, unban } from "@/lib/llm-utils";
import type { ReviewFindings } from "./reviews";
import { QUESTION_RULES, weakness } from "@/lib/projects/question-bank";
import type { StoreData, YoutubeData } from "./sources";

export type EvidenceItem = { key: string; text: string; count: number };
export type Hypothesis = { statement: string; evidence: EvidenceItem[]; thin: boolean; test: string; decision: string };
export type Question = { question: string; why: string };

/** Every measured fact the LLM may cite, with the wording shown on the page. */
export function evidenceOptions(f: ReviewFindings, yt: YoutubeData | null): EvidenceItem[] {
  const items: EvidenceItem[] = [];
  for (const t of f.themes) if (t.count > 0) items.push({ key: `theme:${t.key}`, text: `${t.label}: ${t.count} of ${f.lowCount} low-star reviews (${t.share}%)`, count: t.count });
  for (const m of f.motivations) items.push({ key: `motive:${m.key}`, text: `${m.label}: mentioned in ${m.count} of ${f.positiveCount} positive reviews (${m.share}%)`, count: m.count });
  if (f.repeated.count) items.push({ key: "repeated", text: `${f.repeated.count} of ${f.repeated.positive} positive reviews repeat the same phrases in bursts`, count: f.repeated.count });
  const recent = f.periods.at(-1);
  if (recent) items.push({ key: "trend", text: `Low-star share in the latest half-month: ${recent.share}% of ${recent.n} reviews`, count: recent.n });
  items.push({ key: "replies", text: `The company replied to ${f.replies.low}% of ${f.replies.lowCount} low-star Play reviews`, count: f.replies.lowCount });
  if (yt) items.push({ key: "youtube", text: `YouTube: ${yt.sampled} recent videos, median ${yt.medianViews ?? 0} views, ${yt.subscribers ?? 0} subscribers`, count: yt.sampled });
  return items;
}

const Out = z.object({
  hypotheses: z.array(z.object({ statement: z.string().min(10), evidence: z.array(z.string()).default([]), test: z.string().min(10), decision: z.string().min(10) })).default([]),
  questions: z.array(z.object({ question: z.string().min(10), why: z.string().min(5) })).default([]),
});

const SYSTEM = `You are a customer research lead for Indian consumer companies.
Rules:
- Use only the data in the user message, not your own knowledge of the company.
- Every hypothesis is an unproven statement to test, worded with "may" (for example, "Buyers may..."). Never state one as fact.
- Do not write numerals or percentages. The app shows all numbers itself.
- Decision rules must say what the team will do under each outcome, and say the exact threshold is to be agreed before the test.
- Tests must use order data, customer interviews, surveys or live organic content experiments.
- Clarifying questions follow these rules: ${QUESTION_RULES}
- Plain, direct English. Return only valid JSON with no commentary.`;

export async function writeInsights(store: StoreData, f: ReviewFindings, yt: YoutubeData | null, options: EvidenceItem[]) {
  const data = {
    company: store.name,
    listing_description: store.description.slice(0, 1500),
    evidence_options: options.map((o) => ({ key: o.key, fact: o.text })),
    sample_low_star_reviews: f.themes.slice(0, 4).flatMap((t) => t.examples.map((e) => ({ theme: t.label, text: e.text }))),
  };
  const prompt = `DATA:\n${JSON.stringify(data, null, 1)}\n\nReturn JSON:
{
  "hypotheses": [ { "statement": "one testable sentence about customer behaviour", "evidence": ["key from evidence_options"], "test": "how to test it, one sentence", "decision": "what to do under each outcome, one sentence" } ],
  "questions": [ { "question": "a clarifying question for the company's founders that this data raises and cannot answer", "why": "what the answer changes, one sentence" } ]
}
Give six to eight hypotheses, each citing at least one key, and five to seven questions. Cover why people buy, what stops them trusting the company, and how sellers or repeat customers behave, where the data allows.`;
  const allowed = allowedNumbers(prompt);
  const clean = (s: string) => unban(scrubNumbers(s, allowed));
  const byKey = new Map(options.map((o) => [o.key, o]));

  const text = await complete(SYSTEM, [{ role: "user", content: prompt }], {
    purpose: "company-insights",
    json: true,
    schema: z.toJSONSchema(Out, { io: "output" }),
    accept: (t) => Out.safeParse(safeJson(t)).success,
  });
  const parsed = Out.safeParse(safeJson(text));
  if (!parsed.success) return null;

  const hypotheses: Hypothesis[] = parsed.data.hypotheses
    .map((h) => {
      const evidence = h.evidence.map((k) => byKey.get(k)).filter((x): x is EvidenceItem => !!x);
      return { statement: clean(h.statement), evidence, thin: evidence.every((e) => e.count < 10), test: clean(h.test), decision: clean(h.decision) };
    })
    .filter((h) => h.evidence.length > 0 && h.statement && h.test && h.decision);
  const questions: Question[] = parsed.data.questions.map((q) => ({ question: clean(q.question), why: clean(q.why) })).filter((q) => q.question && q.why && !weakness(q.question));
  return hypotheses.length ? { hypotheses, questions } : null;
}

/** Used when the LLM is busy: plain hypotheses from the largest measured themes, so the report still stands. */
export function ruleBasedHypotheses(f: ReviewFindings, options: EvidenceItem[]): Hypothesis[] {
  const byKey = new Map(options.map((o) => [o.key, o]));
  const out: Hypothesis[] = f.themes
    .filter((t) => t.count > 0)
    .slice(0, 3)
    .map((t) => {
      const evidence = [byKey.get(`theme:${t.key}`)!];
      return {
        statement: `"${t.label}" may be limiting trust and repeat use.`,
        evidence,
        thin: t.count < 10,
        test: "Compare repeat rates for customers who did and did not hit this problem in order and support data, then interview people from both groups.",
        decision: "If repeat use is clearly lower after this problem, fix it before spending on awareness. Agree the threshold before looking at the data.",
      };
    });
  const lead = f.motivations[0];
  if (lead?.count) {
    out.push({
      statement: `${lead.label} may be the strongest reason people choose this company.`,
      evidence: [byKey.get(`motive:${lead.key}`)!],
      thin: lead.count < 10,
      test: "Run the message experiment below with one message per motivation, same product and format, and no paid boost.",
      decision: "Lead with the message that wins transactions in repeated rounds. Agree the threshold before the test.",
    });
  }
  return out;
}

export { LlmBusyError };

export const CORE_QUESTIONS: { group: string; items: Question[] }[] = [
  {
    group: "Scope and access",
    items: [
      { question: "What decision will this analysis feed, and by what date?", why: "It decides how many experiment rounds fit." },
      { question: "Who approves content, and can we publish on the company's channels directly?", why: "Live experiments depend on it." },
      { question: "Can we get anonymised order, listing, support and return data, and does customer consent cover that use?", why: "Most hypotheses cannot be settled without it. The company's counsel should confirm consent." },
      { question: "Can we see Instagram, YouTube, LinkedIn, analytics and Search Console insights?", why: "Those channels cannot be read from public data." },
      { question: "What was spent on ads by channel and video, and which videos were boosted?", why: "Without it, paid and organic results cannot be separated." },
    ],
  },
  {
    group: "Definitions",
    items: [
      { question: "Which single metric decides a winning experiment: sign-ups, first transactions or repeat purchases?", why: "Each can produce a different winner." },
      { question: "How are the company's headline numbers defined: placed or delivered sales, and buying again or only returning to the app?", why: "Public claims can't be compared without definitions." },
    ],
  },
  {
    group: "Operations and brand",
    items: [
      { question: "Which cities come next, and when will operations be live there?", why: "Local demand shouldn't be built where the company can't deliver." },
      { question: "Which brand elements can change, and which are fixed?", why: "It sets the limits of any message test." },
      { question: "Which languages can the team create content in and support customers in?", why: "Regional tests are only fair if customers can get help in that language." },
    ],
  },
];

export const PATHWAY = [
  { name: "Agree the ground rules", detail: "Answer the scope and definition questions, secure data and approvals, and agree decision rules before any result comes in.", gate: "Data and approvals in place? If not, do desk work and interviews only." },
  { name: "Test operations with the company's data", detail: "Measure delivery, return and repeat rates by category. Build the channel funnel and cluster orders.", gate: "Do failures lower repeat use? If yes, fix them before a national push." },
  { name: "Talk to customers", detail: "Interview repeat and unhappy customers, sellers where relevant, competitors' users and non-users. Ask about past events, not opinions.", gate: null },
  { name: "Run live experiments", detail: "Record an organic baseline, give each post its own tracking link, and keep paid off or report it separately.", gate: "Did results repeat across rounds? If not, iterate and rerun." },
  { name: "Deliver", detail: "Positioning recommendation, consumer insights, experiment results and an organic playbook the team can keep running.", gate: null },
];

export const EXPERIMENTS = [
  { name: "Strongest message", varies: "One message per leading motivation", fixed: "Product, format, length, channel, no paid boost", measure: "Tracked visits or sign-ups per reach, then transactions" },
  { name: "National vs local", varies: "National content, city story, regional language, local creator", fixed: "Product and offer, in cities the company can serve", measure: "Sign-ups or intent per reach, by city" },
  { name: "Organic engine", varies: "Repeatable formats: deals, customer stories, comparisons, behind the scenes, creators", fixed: "Tracking and posting routine", measure: "Reach, visits, sign-ups and transactions per format" },
];
