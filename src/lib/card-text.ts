// Plain-text form of a card. Pure, so the browser (copy all) and the server (card_events) share it.
import type { AdContent, CardContent, CardType, PhotoContent, ReelContent, TitleFixContent } from "./cards";

/** Plain text of a card, for copy-all and for card_events original/final text. */
export function cardText(type: CardType, content: CardContent): string {
  if (type === "reel_idea") {
    const r = content as ReelContent;
    return [`${r.name} (reel, ${r.format})`, `On screen: ${r.hook_text}`, `First line: ${r.first_line}`, ...r.beats.map((b) => `${b.label}: ${b.line}`), `Shots: ${r.shots.join("; ")}`, `Product: ${r.product ?? "pick a product"}`].join("\n");
  }
  if (type === "static_ad") {
    const a = content as AdContent;
    return [`${a.name} (static ad)`, `Headline: ${a.headline}`, `Sub-line: ${a.subline}`, `CTA: ${a.cta}`, `Product: ${a.product ?? "pick a product"}`].join("\n");
  }
  if (type === "product_photo") {
    const p = content as PhotoContent;
    return [`${p.name} (product photo)`, `Product: ${p.product ?? "pick a product"}`, `Backdrop: ${p.backdrop}`, `Props: ${p.props}`, `Angle: ${p.angle}`, `Light: ${p.light}`, `Mood: ${p.mood}`].join("\n");
  }
  const t = content as TitleFixContent;
  return [`${t.name} (title fix)`, `Before: ${t.before}`, `After: ${t.after}`, `Uses: ${t.features_used.join(", ")}`].join("\n");
}

