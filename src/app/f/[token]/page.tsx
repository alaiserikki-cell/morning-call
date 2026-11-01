import { loadShare, recordOpen } from "@/lib/share";
import { loadKit } from "@/lib/brandkit";
import { buildFeedContext } from "@/lib/feed-context";
import BrandKitStrip from "@/components/BrandKitStrip";
import SharedFeed from "@/components/feed/SharedFeed";

export const dynamic = "force-dynamic";

// Shared feed: brand kit + cards only, read from what's stored. No login.
export default async function SharePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const share = await loadShare(token);
  if (!share) {
    return (
      <main className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="text-xl font-bold">This link doesn&apos;t work</h1>
        <p className="mt-2 text-sm text-muted">Ask whoever sent it for a new one.</p>
      </main>
    );
  }
  await recordOpen(token);
  const kit = await loadKit(share.link.brandId).catch(() => null);
  const ctx = buildFeedContext(share.analysis, kit, token);
  return (
    <main className="mx-auto max-w-3xl px-4 py-6 sm:px-6">
      <h1 className="text-xl font-extrabold tracking-tight text-ink">{share.analysis.brandName}: cards to review</h1>
      <p className="text-sm text-muted">Approve, improve, remix or skip each one. About 2 minutes.</p>
      <BrandKitStrip kit={kit} brandId={share.link.brandId} brandName={share.analysis.brandName} readOnly />
      <section className="mt-6">
        <SharedFeed cards={share.cards} ctx={ctx} />
      </section>
    </main>
  );
}
