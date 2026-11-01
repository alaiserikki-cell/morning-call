import type { PhotoContent } from "@/lib/cards";
import { proxied } from "@/lib/format";
import type { FeedKit, FeedProduct } from "./types";

const NOTES: { key: keyof PhotoContent; label: string }[] = [
  { key: "backdrop", label: "Backdrop" },
  { key: "props", label: "Props" },
  { key: "angle", label: "Angle" },
  { key: "light", label: "Light" },
  { key: "mood", label: "Mood" },
];

/** Shoot brief laid out around the real product image, with the brand's colors as swatches. */
export default function Moodboard({ brief, product, kit }: { brief: PhotoContent; product: FeedProduct | null; kit: FeedKit }) {
  return (
    <div className="grid gap-3 rounded-xl bg-tint-2 p-3 sm:grid-cols-[1fr_1.1fr]">
      <div className="relative flex min-h-48 items-center justify-center overflow-hidden rounded-lg" style={{ background: `linear-gradient(135deg, ${kit.colors[0] ?? "#eee"}33, ${kit.colors[1] ?? kit.colors[0] ?? "#ddd"}55)` }}>
        {product?.imageUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={proxied(product.imageUrl)!} alt={product.name} className="max-h-52 max-w-[85%] object-contain drop-shadow-xl" />
        ) : (
          <span className="text-sm font-semibold text-muted">needs a product image</span>
        )}
        <div className="absolute bottom-2 left-2 flex gap-1">
          {kit.colors.map((c) => (
            <span key={c} title={c} className="h-4 w-4 rounded-full border border-white/70" style={{ background: c }} />
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {NOTES.map(({ key, label }, i) => (
          <div key={key} className={`rounded-lg bg-white p-2.5 shadow-soft ${i === NOTES.length - 1 ? "col-span-2" : ""}`} style={{ transform: `rotate(${[-1, 0.8, 0.6, -0.7, 0][i]}deg)` }}>
            <p className="text-[10px] font-bold uppercase tracking-wider text-accent">{label}</p>
            <p className="mt-0.5 text-xs leading-snug text-ink">{String(brief[key])}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
