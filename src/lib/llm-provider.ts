import Anthropic from "@anthropic-ai/sdk";

export type Turn = { role: "user" | "assistant"; content: string };

// Errors worth retrying on another key or model: auth, quota, overload.
const RETRYABLE = new Set([401, 403, 408, 429, 500, 502, 503, 504]);

/**
 * One text completion. Uses Gemini when GEMINI_API_KEYS is set (comma-separated keys,
 * tried in order, then LLM_FALLBACK_MODELS), otherwise Anthropic.
 */
export async function complete(system: string, turns: Turn[], opts: { json?: boolean } = {}): Promise<string> {
  const model = process.env.LLM_MODEL;
  if (!model) throw new Error("LLM_MODEL must be set");
  const geminiKeys = (process.env.GEMINI_API_KEYS ?? "").split(",").map((k) => k.trim()).filter(Boolean);
  if (geminiKeys.length) {
    const models = [model, ...(process.env.LLM_FALLBACK_MODELS ?? "").split(",").map((m) => m.trim()).filter(Boolean)];
    return gemini(system, turns, geminiKeys, models, !!opts.json);
  }
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new Error("Set GEMINI_API_KEYS or ANTHROPIC_API_KEY");
  const res = await new Anthropic({ apiKey }).messages.create({ model, max_tokens: 4000, system, messages: turns });
  return res.content.map((b) => (b.type === "text" ? b.text : "")).join("");
}

async function gemini(system: string, turns: Turn[], keys: string[], models: string[], json: boolean) {
  const errors: string[] = [];
  for (const model of models) {
    for (const [i, key] of keys.entries()) {
      const res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: system }] },
          contents: turns.map((t) => ({ role: t.role === "assistant" ? "model" : "user", parts: [{ text: t.content }] })),
          generationConfig: { maxOutputTokens: 8192, ...(json ? { responseMimeType: "application/json" } : {}) },
        }),
        signal: AbortSignal.timeout(45_000),
      }).catch((e: Error) => ({ ok: false, status: 0, json: async () => ({ error: { message: e.message } }) }) as const);
      const j: any = await res.json().catch(() => ({}));
      const text = (j.candidates?.[0]?.content?.parts ?? []).map((p: any) => (p.thought ? "" : p.text ?? "")).join("");
      if (res.ok && text) return text;
      errors.push(`${model} key#${i + 1}: ${res.status} ${j.error?.message?.slice(0, 120) ?? j.candidates?.[0]?.finishReason ?? "empty"}`);
      if (res.ok || res.status === 0 || RETRYABLE.has(res.status)) continue;
      break; // a 400 means the request itself is wrong; another key won't help, try the next model
    }
  }
  throw new Error(`All Gemini keys/models failed: ${errors.join(" | ")}`);
}
