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
 * Private mode: Ollama on this computer, at a fixed loopback address. Output isn't cached, so
 * deleting a project leaves no copy behind. Streams so a slow model can't trip a request timeout.
 */
async function completeLocal(system: string, turns: Turn[], opts: { purpose: string; json?: boolean; schema?: object }) {
  const model = process.env.LOCAL_MODEL;
  if (!model) throw new Error("LOCAL_MODEL must be set in private mode");
  if (/cloud/i.test(model)) throw new Error("Private mode refuses cloud models.");
  let res: Response;
  try {
    res = await fetch("http://127.0.0.1:11434/api/chat", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "system", content: system }, ...turns],
        stream: true,
        keep_alive: "15m",
        // A schema holds a small model to the exact shape the code expects.
        ...(opts.json ? { format: opts.schema ?? "json" } : {}),
        options: { num_ctx: 8192, num_predict: 4096, temperature: 0.2 },
      }),
    });
  } catch {
    await log(model, opts.purpose, "error", 1);
    throw new Error("The local AI isn't running. Start Ollama, then try again.");
  }
  if (!res.ok || !res.body) {
    await log(model, opts.purpose, "error", 1);
    throw new Error(`The local AI couldn't answer (${res.status}). It may have run out of memory, so close other apps and try again.`);
  }
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let text = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (value) buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = done ? "" : (lines.pop() ?? "");
    for (const line of lines) {
      if (!line.trim()) continue;
      const part = JSON.parse(line) as { message?: { content?: string }; error?: string };
      if (part.error) {
        await log(model, opts.purpose, "error", 1);
        throw new Error(`The local AI stopped: ${part.error}`);
      }
      text += part.message?.content ?? "";
    }
    if (done) break;
  }
  await log(model, opts.purpose, "ok", 1);
  return text;
}

/**
 * One Gemini completion, cached in Neon by a hash of model + prompt so the same input is
 * never sent twice. Output is only cached when `accept` says it's usable.
 */
export async function complete(
  system: string,
  turns: Turn[],
  opts: { purpose: string; json?: boolean; accept?: (text: string) => boolean; schema?: object },
): Promise<string> {
  // Private mode never reaches the Gemini code below, even if a key is around.
  if (process.env.MC_PRIVATE === "1") return completeLocal(system, turns, opts);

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
