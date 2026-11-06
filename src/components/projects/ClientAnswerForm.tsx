"use client";

import { useState } from "react";

type Q = { id: string; question: string; why: string; priority: string };

export default function ClientAnswerForm({ token, questions, initial }: { token: string; questions: Q[]; initial: Record<string, string> }) {
  const [values, setValues] = useState<Record<string, string>>(initial);
  const [status, setStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const filled = questions.filter((q) => values[q.id]?.trim()).length;

  async function save() {
    setStatus("saving");
    try {
      const res = await fetch(`/api/q/${token}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ answers: questions.map((q) => ({ id: q.id, answer: values[q.id] ?? "" })) }) });
      setStatus(res.ok ? "saved" : "error");
    } catch {
      setStatus("error");
    }
  }

  return (
    <div className="mt-6 space-y-4">
      {questions.map((q) => (
        <label key={q.id} className="card block p-4">
          <span className="text-sm font-semibold text-ink">{q.id}. {q.question}</span>
          {q.priority === "must" && <span className="ml-2 rounded-full bg-tint px-2 py-0.5 text-[11px] font-semibold text-accent-dark">Important</span>}
          <span className="mt-1 block text-xs text-muted">{q.why}</span>
          <textarea
            rows={3}
            value={values[q.id] ?? ""}
            onChange={(e) => {
              setValues({ ...values, [q.id]: e.target.value });
              setStatus("idle");
            }}
            className="mt-2 w-full rounded-xl border border-line px-3 py-2 text-sm outline-none focus:border-accent/60"
          />
        </label>
      ))}
      <div className="sticky bottom-4 card flex items-center justify-between gap-3 p-3">
        <span className="text-sm text-muted">
          {filled} of {questions.length} answered
          {status === "saved" && <b className="ml-2 text-good">Saved. Thank you.</b>}
          {status === "error" && <b className="ml-2 text-bad">Couldn&apos;t save. Try again.</b>}
        </span>
        <button onClick={save} disabled={status === "saving"} className="btn-primary">{status === "saving" ? "Saving" : "Save answers"}</button>
      </div>
    </div>
  );
}
