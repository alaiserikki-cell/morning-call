// Checks applied in code to anything the LLM writes. No extra LLM calls.

export function safeJson(text: string): unknown {
  try {
    const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    const body = fenced ? fenced[1] : text;
    return JSON.parse(body.slice(body.indexOf("{"), body.lastIndexOf("}") + 1));
  } catch {
    return null;
  }
}

const NUM = /\d+(?:[.,]\d+)*/g;
const normNum = (n: string) => n.replace(/,/g, "");

/** Every number that appears in the data we sent; anything else in LLM output was made up. */
export function allowedNumbers(prompt: string) {
  return new Set((prompt.match(NUM) ?? []).map(normNum));
}

/** Drops sentences that contain a number not present in the data we sent ("1,899" matches "1899"). */
export function scrubNumbers(text: string, allowed: Set<string>) {
  const sentences = text.match(/[^.!?\n]+[.!?]*\s*/g) ?? [text];
  return sentences
    .filter((s) => (s.match(NUM) ?? []).every((n) => allowed.has(normNum(n))))
    .join("")
    .trim();
}

/** True when a short line (headline, title) only uses numbers from the data. */
export function numbersAllowed(text: string, allowed: Set<string>) {
  return (text.match(NUM) ?? []).every((n) => allowed.has(normNum(n)));
}

// Brochure words the brief bans; swapped for plain ones rather than dropping the card.
const BANNED: [RegExp, string][] = [
  [/\belevat(e|es|ed|ing)\b/gi, "lift"],
  [/\bseamless(ly)?\b/gi, "smooth"],
  [/\bunlock(s|ed|ing)?\b/gi, "get"],
  [/\beffortless(ly)?\b/gi, "easy"],
  [/\bgame[- ]?changer(s)?\b/gi, "big deal"],
  [/\brevolutioni[sz](e|es|ed|ing)\b/gi, "change"],
];
export const BANNED_WORDS = ["elevate", "seamless", "unlock", "effortless", "game-changer", "revolutionize"];

export function unban(text: string) {
  return BANNED.reduce((t, [re, plain]) => t.replace(re, plain), text);
}

/** Cuts a line to at most n words (word count limits from the brief). */
export function maxWords(text: string, n: number) {
  const words = text.trim().split(/\s+/);
  return words.length <= n ? text.trim() : words.slice(0, n).join(" ").replace(/[,;:–-]+$/, "");
}
