import type { Metadata } from "next";
import Link from "next/link";
import { getProject } from "@/lib/projects/store";
import Workspace from "@/components/projects/Workspace";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Client project — Morning Call", robots: { index: false, follow: false }, referrer: "no-referrer" };

export default async function ProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const p = await getProject(id).catch(() => null);
  if (!p) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-24 text-center">
        <h1 className="text-2xl font-bold">Project not found</h1>
        <Link href="/projects" className="btn-primary mt-6">All projects</Link>
      </main>
    );
  }
  return <Workspace initial={p} />;
}
