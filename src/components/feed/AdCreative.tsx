"use client";

import { forwardRef, useRef, useState } from "react";
import { toPng } from "html-to-image";
import type { AdContent } from "@/lib/cards";
import { fmtPrice, proxied, textOn } from "@/lib/format";
import type { FeedKit, FeedProduct } from "./types";

// Display sizes; PNG export scales them to 1080x1080 and 1080x1920.
export const SIZES = { square: { w: 320, h: 320, label: "1:1" }, story: { w: 180, h: 320, label: "9:16" } } as const;
export type AdSize = keyof typeof SIZES;

type Props = { ad: AdContent; product: FeedProduct | null; kit: FeedKit; brandName: string; size: AdSize };

/** The ad itself: brand colors, logo and the real product image, laid out as an HTML/CSS template. */
export const AdArtboard = forwardRef<HTMLDivElement, Props>(function AdArtboard({ ad, product, kit, brandName, size }, ref) {
  const { w, h } = SIZES[size];
  const bg = kit.colors[0] ?? "#1f1d24";
  const accent = kit.colors[1] ?? kit.colors[0] ?? "#e0336f";
  const fg = textOn(bg);
  const price = product ? fmtPrice(product.price, product.currency) : null;
  const story = size === "story";
  return (
    <div ref={ref} style={{ width: w, height: h, background: bg, color: fg, fontFamily: "var(--font-jakarta), system-ui, sans-serif" }} className="relative flex shrink-0 flex-col overflow-hidden">
      {/* Soft accent disc behind the product */}
      <div style={{ background: accent, opacity: 0.35, width: story ? 220 : 260, height: story ? 220 : 260, right: story ? -60 : -50, top: story ? 70 : 20 }} className="absolute rounded-full" />
      <div className="relative flex items-center gap-1.5" style={{ padding: story ? "12px 12px 0" : "14px 16px 0" }}>
        {kit.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={proxied(kit.logoUrl)!} alt="" crossOrigin="anonymous" style={{ height: story ? 18 : 22, maxWidth: 90, background: kit.logoLight ? "transparent" : "rgba(255,255,255,.92)", borderRadius: 6, padding: kit.logoLight ? 0 : 2 }} className="object-contain" />
        ) : (
          <span style={{ fontSize: 11, fontWeight: 800, letterSpacing: ".04em" }}>{brandName.toUpperCase()}</span>
        )}
      </div>
      <div className={`relative flex flex-1 ${story ? "flex-col" : "flex-row"} items-center`} style={{ padding: story ? "6px 12px 12px" : "6px 16px 14px", gap: story ? 6 : 10 }}>
        <div className={story ? "order-2 w-full" : "w-[55%]"}>
          <p style={{ fontSize: story ? 17 : 21, lineHeight: 1.1, fontWeight: 800, letterSpacing: "-.01em" }}>{ad.headline}</p>
          <p style={{ fontSize: story ? 10 : 11, lineHeight: 1.35, marginTop: 6, opacity: 0.85 }}>{ad.subline}</p>
          <div className="flex flex-wrap items-center" style={{ gap: 6, marginTop: story ? 10 : 12 }}>
            <span style={{ background: accent, color: textOn(accent), fontSize: story ? 10 : 11, fontWeight: 700, padding: "6px 12px", borderRadius: 999 }}>{ad.cta}</span>
            {price && <span style={{ fontSize: story ? 11 : 12, fontWeight: 800 }}>{price}</span>}
          </div>
        </div>
        <div className={`${story ? "order-1 w-full flex-1" : "w-[45%] self-stretch"} flex items-center justify-center`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={proxied(product?.imageUrl)!} alt={product?.name ?? ""} crossOrigin="anonymous" style={{ maxHeight: story ? 150 : 200, filter: "drop-shadow(0 10px 18px rgba(0,0,0,.28))" }} className="max-w-full object-contain" />
        </div>
      </div>
      {product && <p style={{ fontSize: 8, opacity: 0.7, padding: story ? "0 12px 8px" : "0 16px 8px" }} className="relative truncate">{product.name}</p>}
    </div>
  );
});

export async function downloadPng(node: HTMLElement, size: AdSize, filename: string) {
  const dataUrl = await toPng(node, { pixelRatio: size === "square" ? 1080 / SIZES.square.w : 1080 / SIZES.story.w, cacheBust: true });
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = filename;
  a.click();
}

export const pngName = (brandName: string, ad: AdContent, size: AdSize) =>
  `${brandName}-${ad.name}-${size === "square" ? "1x1" : "9x16"}.png`.toLowerCase().replace(/[^a-z0-9.]+/g, "-");

/** Both sizes side by side with "Download PNG" under each, or "needs a product image". */
export default function AdCreative(props: Omit<Props, "size">) {
  const refs = { square: useRef<HTMLDivElement>(null), story: useRef<HTMLDivElement>(null) };
  const [busy, setBusy] = useState<AdSize | null>(null);
  const [err, setErr] = useState<string | null>(null);

  if (!props.product?.imageUrl) {
    return (
      <div className="flex h-40 items-center justify-center rounded-xl border-2 border-dashed border-line bg-tint-2 text-sm font-semibold text-muted">
        needs a product image
      </div>
    );
  }

  async function save(size: AdSize) {
    const node = refs[size].current;
    if (!node) return;
    setBusy(size);
    setErr(null);
    try {
      await downloadPng(node, size, pngName(props.brandName, props.ad, size));
    } catch {
      setErr("Couldn't make the PNG. Try again.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <div className="flex gap-3 overflow-x-auto pb-1">
        {(["square", "story"] as const).map((size) => (
          <div key={size} className="shrink-0">
            <div className="overflow-hidden rounded-lg shadow-soft">
              <AdArtboard ref={refs[size]} {...props} size={size} />
            </div>
            <button onClick={() => save(size)} disabled={busy !== null} className="mt-1.5 text-xs font-semibold text-accent hover:underline disabled:opacity-50">
              {busy === size ? "Making PNG…" : `Download PNG (${SIZES[size].label})`}
            </button>
          </div>
        ))}
      </div>
      {err && <p className="text-xs text-bad">{err}</p>}
    </div>
  );
}
