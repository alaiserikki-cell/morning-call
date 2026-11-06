// Questions a strong marketer asks before assuming anything. The AI only adds a few tailored ones,
// which must pass the checks below; the core is written here so quality doesn't depend on the model.
// Method, in our own words:
//  - Past, specific events, never hypotheticals ("would this help?" gets a polite yes). Mesa, The Art of Selling.
//  - A second question, because real cost usually sits one level below the first answer. Same source.
//  - "We tried that" is the strongest signal of a real priority. Same source.
//  - Trigger, job and outcome, in the customer's own words, functional, emotional and social. Same source (JTBD).
//  - Business first, then customers, brand, gap. github.com/JOJOLK-Brand/brand-diagnosis-analyzer (framework only).
import type { Dimension, ProjectQuestion, QuotedItem } from "./brief";

export type BankQuestion = Omit<ProjectQuestion, "id">;

const q = (dimension: Dimension, priority: "must" | "should", question: string, followUp: string, why: string, listenFor: string, assumption: string): BankQuestion => ({ dimension, priority, question, followUp, why, listenFor, assumption, standard: true });

export const BANK: BankQuestion[] = [
  q("Scope", "must", "What happened in the last few months that put this on the agenda now?", "Who raised it first, and what did it cost you by then?", "The trigger shows the real problem, which may differ from the brief.", "A dated event and a cost. A vague 'we want to grow' means no urgent trigger.", "That the stated problem is the real one."),
  q("Scope", "must", "What decision will this work feed, who makes it, and by what date?", "What happens if that decision slips by three months?", "It sets how much testing fits and whose view counts.", "One named person and a date. Several approvers means more time.", "That there's time and one decision-maker."),
  q("Scope", "must", "What have you already tried for this, what did it cost, and what happened?", "Why do you think it fell short?", "It avoids repeating work and shows what to de-risk.", "A failed attempt is good news: it proves this is a real priority.", "That this is a fresh start."),
  q("Data and measurement", "must", "Which one number decides whether this worked, what is it today, and what was it a year ago?", "Who owns that number, and when did they last report it?", "Without a baseline, no result can be judged.", "An actual figure and an owner. 'We'd have to check' is itself a finding.", "That success is defined and tracked."),
  q("Data and measurement", "must", "For the last 12 months, what were new customers, repeat rate, acquisition cost and margin per order, by month if you have it?", "Which of these do you trust least, and why?", "Growth that loses money per order needs a different plan.", "Whether the unit economics can support the plan at all.", "That growth is profitable to pursue."),
  q("Data and measurement", "must", "What customer, order and marketing data can you share, and does customer consent cover this use?", "Who has to sign that off, and how long does it usually take?", "It decides which hypotheses can be tested on real behaviour.", "A named owner, and any legal delay to plan around.", "That the data exists and can be used."),
  q("Customer", "must", "Tell me about the last three customers who left or complained. What happened, in their words?", "How do you know that was the real reason?", "Stated reasons are often the team's theory, not the customer's.", "Actual cases and quotes, not a summary. Watch for 'we think'.", "That the team knows why customers leave."),
  q("Customer", "must", "Think of your last five best customers. What was happening in their lives when they first bought?", "What did they use before you, and what finally made them switch?", "The trigger and the old alternative are what messaging must speak to.", "Job in 'when, I want to, so I can' form, including how they wanted to feel.", "That the assumed customer and need are right."),
  q("Customer", "should", "When someone last came close to buying and didn't, what stopped them? How do you know?", "What did they do instead?", "Non-buyers show barriers your customers can't.", "Whether anyone has ever asked a non-buyer.", "That the barriers are understood."),
  q("Product", "should", "What came up most in support last month, and how many times?", "What did you change the last time this came up?", "Marketing can't outrun a repeated product failure.", "A count from tickets. Compare it with what public reviews say.", "That the product delivers what marketing promises."),
  q("Product", "should", "When did you last change prices, and what happened to sales and repeat orders?", "How did customers react, in their words?", "It shows real price sensitivity rather than the team's opinion.", "A dated change with a result. Never tested means price is a guess.", "That pricing is understood."),
  q("Brand", "must", "How do you describe your brand in one sentence, and when did a customer last say something like it back to you?", "What did they say instead, if not that?", "A promise customers don't repeat isn't positioning yet.", "The gap between the company's words and customers' words.", "That the positioning has landed."),
  q("Brand", "should", "When you last lost a customer to a competitor, who was it and what did the customer say tipped them?", "Where do you lose most often, and to whom?", "The real competitor is often not the one on the slide.", "Named rivals and reasons, including 'doing nothing'.", "That the competition is correctly identified."),
  q("Channel", "must", "Where did last quarter's new customers come from, by channel, and what did each channel cost?", "How do you attribute a customer, and what falls under 'unknown'?", "Channel advice is guesswork without this, and paid can hide inside organic numbers.", "Spend next to customers, and the size of 'unknown'.", "That channel performance is known."),
  q("Channel", "should", "Which channel or campaign did you last stop, and why?", "What would have had to be true for you to keep it?", "Past stops reveal what the team actually believes about channels.", "Whether it was stopped on data or on opinion.", "That past channel decisions were evidence-based."),
  q("Communication", "should", "Which post or campaign in the last six months moved sales rather than likes? How do you know?", "Was any money behind it?", "It separates reach from results, and organic from paid.", "A link to a transaction. Often nobody can show one, and that's a finding.", "That content is known to drive sales."),
  q("Scope", "should", "What can't change: budget, brand elements, channels, legal limits?", "Who could change it if the evidence were strong?", "It sets the limits of any recommendation.", "Which limits are real and which are habit.", "That every option is open."),
];

const BELIEF = /\b(believe|think|feel|assume|suspect|seems?|probably|likely|perceive)\b/i;
const CLAIMED_NUMBER = /\d|\b(half|most|majority|many|few|third|quarter)\b/i;

/** Questions built from the client's own verified words, so they're specific without relying on the model. */
export function claimQuestions(facts: QuotedItem[], goals: QuotedItem[]): BankQuestion[] {
  const out: BankQuestion[] = [];
  const seen = new Set<string>();
  const add = (quote: string, make: (w: string) => BankQuestion) => {
    const k = quote.trim().toLowerCase();
    if (seen.has(k)) return;
    seen.add(k);
    out.push(make(`You wrote: "${quote.trim().replace(/[,;:.]+$/, "")}"`));
  };
  const beliefs = facts.filter((f) => BELIEF.test(f.quote));
  const numbers = facts.filter((f) => !BELIEF.test(f.quote) && CLAIMED_NUMBER.test(f.quote));
  for (const f of beliefs.slice(0, 2)) add(f.quote, (w) => q("Customer", "must", `${w}. What evidence is that based on, and when was it last checked?`, "What would you expect to see if it were wrong?", "A belief can steer the whole plan, so it needs testing first.", "Data or customer quotes, rather than team opinion.", "That this belief is true."));
  for (const f of numbers.slice(0, 2)) add(f.quote, (w) => q("Data and measurement", "must", `${w}. How is that measured, over what period, and where can we see the source?`, "How has it moved over the last 12 months?", "A number with no definition can't be compared or built on.", "A definition and a source, and whether it's rising or falling.", "That this figure means what it appears to."));
  for (const g of goals.slice(0, 1)) add(g.quote, (w) => q("Scope", "must", `${w}. What has to be true for that to count as a success, and by when?`, "Has the company tried anything like it before, and what happened?", "It turns a goal into something that can be judged.", "A measurable result and date, and whether operations can support it.", "That the goal is defined."));
  return out;
}

// Wording that produces polite yeses, or asks the client to do the consultant's job.
const WEAK = [
  /\b(would|could|should|might)\b/i,
  /\bif you\b/i,
  /\bwhat (alternative|strategies|strategy|tactics|ideas|new)\b/i,
  /\bhow (can|to|might|best)\b/i,
  /\bbest way\b/i,
  /\bdo you think\b/i,
  /\bwill\b/i,
];
const ANCHORED = /\b(last|did|was|were|have you|has|had|tried|today|currently|this year|how many|how much|when|who|which|where|tell me|walk me)\b/i;

/** Null when fine, otherwise why a question is too weak to send. */
export function weakness(question: string) {
  if (WEAK.some((re) => re.test(question))) return "hypothetical or asks the client for the answer";
  if (!ANCHORED.test(question)) return "not anchored to a real event, number or person";
  if (question.length > 240) return "too long";
  return null;
}

const QUIET = new Set("what which how who does this that the and for are can you your will whether its with into about from have has been used use last when did tell".split(" "));
const keyWords = (t: string) => new Set(t.toLowerCase().replace(/[^a-z\s-]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !QUIET.has(w)));

/** Small models often repeat a core question in other words. */
export function repeatsBank(question: string) {
  const a = keyWords(question);
  return BANK.some((b) => {
    const c = keyWords(b.question);
    return a.size > 0 && [...a].filter((w) => c.has(w)).length / Math.min(a.size, c.size) >= 0.4;
  });
}

export const QUESTION_RULES = `Good questions are about specific past events, numbers or named people, and things only the client knows.
Never ask hypotheticals ("would", "could", "should"), and never ask the client for ideas or strategy: that is our job.
Bad: "What alternative menus could reduce cancellations?" Good: "When you last changed the menu, what happened to cancellations that month?"
Bad: "How should the brand adapt for new cities?" Good: "Which customers outside your main city have already bought, and what did they say brought them to you?"`;
