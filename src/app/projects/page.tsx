import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { listProjects } from "@/lib/projects/store";
import NewProjectForm from "@/components/projects/NewProjectForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Client projects — Morning Call", robots: { index: false } };

export default async function ProjectsPage() {
  const jar = await cookies();
  const owner = jar.get("mc_viewer")?.value;
  const projects = owner ? await listProjects(owner).catch(() => []) : [];
  return (
    <main className="mx-auto max-w-3xl px-4 pb-20 pt-12 sm:px-6">
      <h1 className="text-3xl font-extrabold tracking-tight text-ink sm:text-4xl">Start from the client&apos;s problem.</h1>
      <p className="mt-3 text-muted">Add their problem statement. You get what they actually said, what&apos;s being assumed, and clarifying questions. Send the questions, bring the answers back, and the hypotheses update from them.</p>
      <NewProjectForm />
      {projects.length > 0 && (
        <section className="mt-10">
          <h2 className="font-bold text-ink">Projects in this browser</h2>
          <div className="mt-3 grid gap-2">
            {projects.map((p) => (
              <Link key={p.id} href={`/projects/${p.id}`} className="card flex items-center justify-between p-4 transition hover:border-accent">
                <span className="font-semibold text-ink">{p.clientName}</span>
                <span className="text-xs text-muted">{p.answered} of {p.total} answered</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  );
}
