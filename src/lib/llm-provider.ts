import { createHash } from "node:crypto";
import { ApiError, GoogleGenAI } from "@google/genai";
import { eq } from "drizzle-orm";
import { db, schema } from "@/db";

export type Turn = { role: "user" | "assistant"; content: string };

/** Gemini kept answering 429 after every retry; the page shows "Busy right now". */
export class LlmBusyError extends Error {
  constructor() {
    super("Busy right now, try again in a minute");
  }
}

const RETRIES = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function log(model: string, purpose: string, status: "ok" | "busy" | "error", attempts: number) {
  if (!db) return;
  await db.insert(schema.llmLog).values({ model, purpose, status, attempts }).catch((e) => console.error("llm_log write failed", e));
}

/**
 * One Gemini completion, cached in Neon by a hash of model + prompt so the same input is
 * never sent twice. Output is only cached when `accept` says it's usable.
 */
export async function complete(
  system: string,
  turns: Turn[],
  opts: { purpose: string; json?: boolean; accept?: (text: string) => boolean },
): Promise<string> {
  const model = process.env.LLM_MODEL;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!model || !apiKey) throw new Error("GEMINI_API_KEY and LLM_MODEL must be set");

  const inputHash = createHash("sha256").update(JSON.stringify({ model, system, turns, json: !!opts.json })).digest("hex");
  if (db) {
    const hit = await db.select().from(schema.llmCache).where(eq(schema.llmCache.inputHash, inputHash)).limit(1).catch(() => []);
    if (hit[0]) return hit[0].output;
  }

  const ai = new GoogleGenAI({ apiKey });
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await ai.models.generateContent({
        model,
        contents: turns.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.content }] })),
        config: {
          systemInstruction: system,
          maxOutputTokens: 8192,
          thinkingConfig: { thinkingBudget: 0 }, // answers are structured JSON; skip thinking to save time and quota
          ...(opts.json ? { responseMimeType: "application/json" } : {}),
        },
      });
      const text = res.text ?? "";
      await log(model, opts.purpose, "ok", attempt + 1);
      if (db && text && (opts.accept?.(text) ?? true)) {
        await db
          .insert(schema.llmCache)
          .values({ inputHash, purpose: opts.purpose, output: text })
          .onConflictDoNothing()
          .catch((e) => console.error("llm_cache write failed", e));
      }
      return text;
    } catch (e) {
      const status = e instanceof ApiError ? e.status : 0;
      if (status === 429 && attempt < RETRIES) {
        await sleep(1000 * 2 ** attempt + Math.random() * 300); // ~1s, 2s, 4s
        continue;
      }
      await log(model, opts.purpose, status === 429 ? "busy" : "error", attempt + 1);
      if (status === 429) throw new LlmBusyError();
      throw e;
    }
  }
}
