import type { AdContent, Card, CardContent, PhotoContent, ReelContent, TitleFixContent } from "@/lib/cards";
import { fmtLift, fmtNum } from "@/lib/format";
import AdCreative from "./AdCreative";
import Moodboard from "./Moodboard";
import type { FeedContext } from "./types";

export const TYPE_LABEL: Record<Card["type"], string> = { reel_idea: "Reel idea", static_ad: "Static ad", product_photo: "Product photo", title_fix: "Title fix" };

export function confidenceStyle(c: Card["confidence"]) {
  if (c === "backed by your data") return "bg-good-tint text-good";
  if (c === "partly backed") return "bg-[#fff4e0] text-[#8a5a00]";
  return "bg-[#efeafd] text-[#5b3fd1]";
}

export const productOf = (content: CardContent, ctx: FeedContext) => {
  const name = (content as { product?: string | null }).product;
  return name ? (ctx.kit.products.find((p) => p.name === name) ?? null) : null;
};

const Label = ({ children }: { children: React.ReactNode }) => <p className="text-[11px] font-bold uppercase tracking-wider text-muted">{children}</p>;

/** The card's own content, by type. */
export function CardBody({ type, content, ctx }: { type: Card["type"]; content: CardContent; ctx: FeedContext }) {
  const product = productOf(content, ctx);
  const productLine = (
    <p className="text-xs text-muted">
      <span className="font-semibold text-ink">Product:</span> {(content as { product?: string | null }).product ?? "pick a product"}
    </p>
  );

  if (type === "reel_idea") {
    const r = content as ReelContent;
    return (
      <div className="space-y-3">
        <div className="rounded-xl bg-ink p-3 text-white">
          <p className="text-[10px] font-bold uppercase tracking-wider text-white/60">On-screen hook · {r.format === "short" ? "Short" : "long-form"}</p>
          <p className="mt-1 text-base font-extrabold leading-snug">{r.hook_text}</p>
          <p className="mt-2 text-sm text-white/85">“{r.first_line}”</p>
        </div>
        <div>
          <Label>Script beats</Label>
          <ol className="mt-1 space-y-1.5">
            {r.beats.map((b, i) => (
              <li key={i} className="grid grid-cols-[5.5rem_1fr] gap-2 text-sm">
                <span className="text-xs font-semibold text-accent-dark">{b.label}</span>
                <span className="text-ink/90">{b.line}</span>
              </li>
            ))}
          </ol>
        </div>
        <div>
          <Label>Shot list</Label>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-ink/90">
            {r.shots.map((s, i) => (
              <li key={i}>{s}</li>
            ))}
          </ul>
        </div>
        {productLine}
      </div>
    );
  }

  if (type === "static_ad") {
    const a = content as AdContent;
    return (
      <div className="space-y-2">
        <AdCreative ad={a} product={product} kit={ctx.kit} brandName={ctx.brandName} />
        <p className="text-xs text-muted">
          <span className="font-semibold text-ink">Copy:</span> {a.headline} · {a.subline} · {a.cta}
        </p>
        {productLine}
      </div>
    );
  }

  if (type === "product_photo") {
    return (
      <div className="space-y-2">
        <Moodboard brief={content as PhotoContent} product={product} kit={ctx.kit} />
        {productLine}
      </div>
    );
  }

  const t = content as TitleFixContent;
  const v = ctx.videos[t.video_id];
  return (
    <div className="space-y-2">
      {v && (
        <a href={`https://www.youtube.com/watch?v=${v.id}`} target="_blank" rel="noreferrer" className="flex items-center gap-3 rounded-xl border border-line p-2 hover:border-accent">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={v.thumbnail} alt="" className="aspect-video w-24 shrink-0 rounded object-cover" />
          <p className="text-xs text-muted">
            {fmtNum(v.views)} views · {fmtLift(v.lift)} lift · bottom 5 on this channel
          </p>
        </a>
      )}
      <div className="rounded-xl bg-bad-tint p-3">
        <Label>Before</Label>
        <p className="mt-0.5 text-sm text-ink line-through decoration-bad/40">{t.before}</p>
      </div>
      <div className="rounded-xl bg-good-tint p-3">
        <Label>After</Label>
        <p className="mt-0.5 text-sm font-semibold text-ink">{t.after}</p>
      </div>
      <p className="text-xs text-muted">Uses: {t.features_used.join(", ")}</p>
    </div>
  );
}

/** Collapsed "Why this card": the pattern and the real videos behind it, with their views and lift. */
export function WhyThisCard({ card, ctx }: { card: Card; ctx: FeedContext }) {
  const pattern = ctx.patterns[card.patternId];
  const features = card.type === "title_fix" ? ctx.eligibleFeatures.filter((f) => (card.content as TitleFixContent).features_used.includes(f.feature)) : [];
  return (
    <details className="group rounded-xl border border-line px-3 py-2">
      <summary className="cursor-pointer list-none text-xs font-semibold text-muted group-open:text-ink">
        <span className="mr-1 inline-block transition group-open:rotate-90">›</span> Why this card
      </summary>
      <div className="mt-2 space-y-2">
        <p className="text-xs text-ink">
          Built from <b>{pattern?.name ?? card.patternName}</b> ({pattern?.kind ?? "pattern"}): {pattern?.point ?? "not available"}
        </p>
        {features.map((f) => (
          <p key={f.feature} className="text-xs text-muted">
            {f.feature}: median lift {fmtLift(f.withMedianLift)} with ({f.withCount} videos) vs {fmtLift(f.withoutMedianLift)} without ({f.withoutCount} videos)
          </p>
        ))}
        <div className="flex gap-2 overflow-x-auto pb-1">
          {card.evidence.map((id) => {
            const v = ctx.videos[id];
            if (!v) return null;
            return (
              <a key={id} href={`https://www.youtube.com/watch?v=${id}`} target="_blank" rel="noreferrer" className="w-32 shrink-0" title={v.title}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={v.thumbnail} alt="" className="aspect-video w-full rounded object-cover" />
                <p className="mt-0.5 line-clamp-1 text-[11px] font-medium text-ink">{v.title}</p>
                <p className="text-[10px] text-muted">
                  {v.isShort ? "Short" : "Long"} · {fmtNum(v.views)} views · {fmtLift(v.lift)}
                </p>
                {v.outlier && <p className="text-[10px] font-semibold text-[#8a5a00]">outlier, may be paid or celebrity-driven</p>}
              </a>
            );
          })}
        </div>
        {!card.evidence.length && <p className="text-xs text-muted">No supporting videos left after the checks, so this is a new bet.</p>}
      </div>
    </details>
  );
}
