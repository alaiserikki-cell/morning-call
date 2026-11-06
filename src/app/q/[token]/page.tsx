import type { Metadata } from "next";
import { getByAnswerToken } from "@/lib/projects/store";
import ClientAnswerForm from "@/components/projects/ClientAnswerForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "A few questions", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function ClientQuestions({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const p = await getByAnswerToken(token).catch(() => null);
  if (!p) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="text-2xl font-bold">This link isn&apos;t valid</h1>
        <p className="mt-2 text-muted">Ask the person who sent it for a new one.</p>
      </main>
    );
  }
  const answers = Object.fromEntries(p.answers.map((a) => [a.questionId, a.answer]));
  return (
    <main className="mx-auto max-w-2xl px-4 py-12 sm:px-6">
      <h1 className="text-2xl font-extrabold tracking-tight text-ink sm:text-3xl">A few questions for {p.clientName}</h1>
      <p className="mt-2 text-sm text-muted">These help us avoid assuming things about your business. Skip anything you don&apos;t know, and say so if an answer is confidential. You can come back to this link later.</p>
      <ClientAnswerForm token={token} questions={p.questions.map((q) => ({ id: q.id, question: q.followUp ? `${q.question} ${q.followUp}` : q.question, why: q.why, priority: q.priority }))} initial={answers} />
    </main>
  );
}
