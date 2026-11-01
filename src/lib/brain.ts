// Browser-side client for the TRIBE v2 worker. Numbers here come from the model, never the LLM.

export const BRAIN_NOTE =
  "Predicted average brain response from a research model (Meta TRIBE v2, CC BY-NC, non-commercial use). It compares ideas against each other. It does not measure likes, views or purchase intent.";

export const REGIONS = [
  { key: "visual", label: "Visual", color: "#e0336f" },
  { key: "auditory", label: "Auditory", color: "#7a5af5" },
  { key: "language", label: "Language", color: "#12805c" },
  { key: "face_body", label: "Face / body", color: "#d48a00" },
] as const;

export type RegionKey = (typeof REGIONS)[number]["key"];

export type BrainResult = {
  times: number[]; // seconds from stimulus start
  regions: Partial<Record<RegionKey, number[]>>;
  overall: number[];
  mean: number;
  first3_mean: number;
  lowest_window: { start: number; end: number; mean: number } | null;
  words?: { start: number; word: string }[];
  duration: number;
};

const TIMEOUT_MS = 3 * 60 * 1000;

/** The text sent to the worker: hook then script, unless the script already opens with the hook. */
export function spokenText(i: { hook: string; script: string }) {
  return i.script.toLowerCase().startsWith(i.hook.toLowerCase().slice(0, 20)) ? i.script : `${i.hook} ${i.script}`;
}

async function token() {
  const res = await fetch("/api/brain/token", { method: "POST" });
  if (!res.ok) throw new Error("unavailable");
  return (await res.json()) as { url: string; token: string };
}

async function call(body: BodyInit, headers: Record<string, string> = {}, timeoutMs = TIMEOUT_MS): Promise<BrainResult> {
  const { url, token: t } = await token();
  const res = await fetch(`${url}/predict`, {
    method: "POST",
    headers: { authorization: `Bearer ${t}`, ...headers },
    body,
    signal: AbortSignal.timeout(timeoutMs),
  });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.error ?? j.detail ?? "unavailable");
  return j as BrainResult;
}

/** Thrown when a script has no stored result and no worker is connected, so the UI hides the brain check. */
export const NO_BRAIN = "no-brain-check";

export async function predictText(text: string, live: boolean) {
  // A real result already computed for this exact script (e.g. on Colab) skips the GPU worker.
  const cached = await fetch("/api/brain/cached", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ text }) }).catch(() => null);
  if (cached?.ok) return (await cached.json()) as BrainResult;
  if (!live) throw new Error(NO_BRAIN);
  return call(JSON.stringify({ text }), { "content-type": "application/json" });
}

export function predictVideo(file: File) {
  const fd = new FormData();
  fd.append("video", file);
  // Uploads can run up to 5 minutes of video, which takes longer than a 45s script.
  return call(fd, {}, 10 * 60 * 1000);
}

/** Finds the script sentence spoken at time t, using the worker's word timings when present. */
export function sentenceAt(script: string, t: number, r: BrainResult): string | null {
  const sentences = script.match(/[^.!?]+[.!?]*/g)?.map((s) => s.trim()).filter(Boolean) ?? [];
  if (!sentences.length) return null;
  const norm = (w: string) => w.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
  if (r.words?.length) {
    // Word index at time t, then walk the script's words to the matching sentence.
    const idx = Math.max(0, r.words.findIndex((w) => w.start >= t));
    let count = 0;
    for (const s of sentences) {
      count += s.split(/\s+/).filter((w) => norm(w)).length;
      if (count > idx) return s;
    }
    return sentences[sentences.length - 1];
  }
  // Fallback: position by share of characters.
  const frac = r.duration > 0 ? Math.min(1, t / r.duration) : 0;
  const target = frac * script.length;
  let pos = 0;
  for (const s of sentences) {
    pos += s.length;
    if (pos >= target) return s;
  }
  return sentences[sentences.length - 1];
}
