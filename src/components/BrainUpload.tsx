"use client";

import { useState } from "react";
import { predictVideo, type BrainResult } from "@/lib/brain";
import BrainChart from "./BrainChart";

const MAX_BYTES = 200 * 1024 * 1024;
const MAX_SECONDS = 300;

function videoDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const v = document.createElement("video");
    v.preload = "metadata";
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(v.src);
      resolve(v.duration);
    };
    v.onerror = () => resolve(NaN);
    v.src = URL.createObjectURL(file);
  });
}

export default function BrainUpload() {
  const [state, setState] = useState<{ status: "idle" } | { status: "running"; name: string } | { status: "done"; name: string; r: BrainResult } | { status: "error"; message: string }>({ status: "idle" });

  async function onFile(file: File | undefined) {
    if (!file) return;
    if (file.type !== "video/mp4") return setState({ status: "error", message: "Please upload an MP4 file." });
    if (file.size > MAX_BYTES) return setState({ status: "error", message: "Video is over 200MB." });
    const d = await videoDuration(file);
    if (Number.isFinite(d) && d > MAX_SECONDS + 0.5) return setState({ status: "error", message: "Video is longer than 5 minutes." });
    setState({ status: "running", name: file.name });
    try {
      const r = await predictVideo(file);
      setState({ status: "done", name: file.name, r });
    } catch {
      setState({ status: "error", message: "Brain check unavailable right now" });
    }
  }

  return (
    <div className="card grid gap-6 p-6 md:grid-cols-[1fr_1.4fr]">
      <div>
        <p className="text-sm text-muted">Upload an MP4 up to 5 minutes and 200MB to see its predicted response over time, the same way the ideas above are checked.</p>
        <label className="mt-4 flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed border-line bg-tint-2 px-4 py-8 text-center transition hover:border-accent">
          <span className="text-sm font-semibold text-ink">Choose a video</span>
          <span className="mt-1 text-xs text-muted">MP4 · ≤ 5 min · ≤ 200MB</span>
          <input type="file" accept="video/mp4" className="sr-only" onChange={(e) => onFile(e.target.files?.[0])} disabled={state.status === "running"} />
        </label>
      </div>
      <div>
        {state.status === "idle" && <div className="flex h-full min-h-40 items-center justify-center rounded-xl bg-tint-2 text-sm text-muted">Your chart will appear here.</div>}
        {state.status === "running" && (
          <div>
            <div className="skeleton h-44 w-full" />
            <p className="mt-2 flex items-center gap-2 text-xs text-muted">
              <span className="h-3 w-3 animate-spin rounded-full border-2 border-accent/30 border-t-accent" /> Running brain check on {state.name}…
            </p>
          </div>
        )}
        {state.status === "error" && <div className="flex h-full min-h-40 items-center justify-center rounded-xl bg-tint-2 px-4 text-center text-sm text-muted">{state.message}</div>}
        {state.status === "done" && (
          <div>
            <p className="mb-2 text-sm font-semibold">{state.name}</p>
            <div className="mb-3 flex flex-wrap gap-4 text-xs text-muted">
              <span>Opening (first 3s): <b className="font-mono text-ink">{state.r.first3_mean.toFixed(3)}</b></span>
              <span>Overall: <b className="font-mono text-ink">{state.r.mean.toFixed(3)}</b></span>
              {state.r.lowest_window && <span>Flattest: <b className="text-ink">{state.r.lowest_window.start.toFixed(0)}–{state.r.lowest_window.end.toFixed(0)}s</b></span>}
            </div>
            <BrainChart r={state.r} />
          </div>
        )}
      </div>
    </div>
  );
}
