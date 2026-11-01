"use client";

import { useState } from "react";

const TABS = [
  { key: "cards", label: "Your cards", title: "Six cards, about two minutes", body: "Reel ideas with a hook and shot list, static ads, a product photo brief and a title fix for one of your weakest videos. Approve, improve, remix or skip each one.", art: <ArtCards /> },
  { key: "ads", label: "Ads from your products", title: "Real products, ready-to-post ads", body: "Ads are laid out with your logo, your colors and real product photos and prices from your store, in 1:1 and 9:16. Download them as PNGs.", art: <ArtAd /> },
  { key: "why", label: "Why each card", title: "Every card shows its proof", body: "Each card is built from a pattern in your own videos and links to them, with real views and lift. Outliers that may be paid or celebrity-driven are flagged.", art: <ArtBars /> },
  { key: "approved", label: "What gets approved", title: "Your choices shape the next six", body: "Skip every title fix and the next batch has none. Approve reel ideas and you get more. Across brands, see which cards each category approves.", art: <ArtSplit /> },
];

export default function FeatureTabs() {
  const [active, setActive] = useState(TABS[0].key);
  const tab = TABS.find((t) => t.key === active)!;
  return (
    <div>
      <div role="tablist" className="mx-auto flex max-w-full gap-1 overflow-x-auto rounded-full border border-line bg-white p-1 shadow-soft sm:w-fit">
        {TABS.map((t) => (
          <button
            key={t.key}
            role="tab"
            aria-selected={active === t.key}
            onClick={() => setActive(t.key)}
            className={`shrink-0 rounded-full px-4 py-2 text-sm font-semibold transition ${active === t.key ? "bg-accent text-white" : "text-muted hover:text-ink"}`}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="card mt-6 grid items-center gap-8 overflow-hidden p-6 sm:p-10 md:grid-cols-2">
        <div>
          <h3 className="text-2xl font-extrabold tracking-tight text-ink">{tab.title}</h3>
          <p className="mt-3 leading-relaxed text-muted">{tab.body}</p>
        </div>
        <div className="rounded-2xl bg-tint-2 p-6">{tab.art}</div>
      </div>
    </div>
  );
}

// Illustrations: abstract shapes only, no data.
function ArtBars() {
  const h = [40, 62, 30, 88, 52, 24, 70, 45];
  return (
    <svg viewBox="0 0 320 180" className="w-full">
      <line x1="10" y1="96" x2="310" y2="96" stroke="#d9cfe0" strokeDasharray="4 4" />
      {h.map((v, i) => (
        <rect key={i} x={20 + i * 36} y={170 - v * 1.6} width="22" height={v * 1.6} rx="6" fill={v > 60 ? "var(--color-accent)" : "#f3c3d5"} />
      ))}
    </svg>
  );
}
function ArtSplit() {
  return (
    <svg viewBox="0 0 320 180" className="w-full">
      {[0, 1].map((c) => (
        <g key={c} transform={`translate(${10 + c * 155} 10)`}>
          <rect width="145" height="160" rx="14" fill="white" />
          <circle cx="22" cy="24" r="8" fill={c ? "#f5c9bf" : "#bfe6d6"} />
          {[0, 1, 2].map((r) => (
            <g key={r} transform={`translate(14 ${50 + r * 36})`}>
              <rect width="117" height="8" rx="4" fill="#ece6f0" />
              <rect y="14" width="30" height="12" rx="3" fill="#f3c3d5" />
              <rect x="36" y="14" width="30" height="12" rx="3" fill="#f3c3d5" />
            </g>
          ))}
        </g>
      ))}
    </svg>
  );
}
function ArtCards() {
  return (
    <svg viewBox="0 0 320 180" className="w-full">
      {[0, 1, 2].map((i) => (
        <g key={i} transform={`translate(${14 + i * 100} ${14 + i * 8})`}>
          <rect width="90" height="140" rx="12" fill="white" stroke="#eee9f0" />
          <rect x="10" y="12" width="40" height="10" rx="5" fill={i === 0 ? "var(--color-accent)" : "#f3c3d5"} />
          {[0, 1, 2, 3, 4].map((r) => (
            <rect key={r} x="10" y={36 + r * 14} width={r % 2 ? 56 : 70} height="6" rx="3" fill="#ece6f0" />
          ))}
          <rect x="10" y="112" width="70" height="16" rx="8" fill="#fdedf3" />
        </g>
      ))}
    </svg>
  );
}
function ArtAd() {
  return (
    <svg viewBox="0 0 320 180" className="w-full">
      <g transform="translate(40 14)">
        <rect width="150" height="150" rx="12" fill="var(--color-accent)" />
        <circle cx="112" cy="70" r="42" fill="white" opacity="0.25" />
        <rect x="88" y="44" width="46" height="56" rx="8" fill="white" />
        <rect x="14" y="40" width="64" height="10" rx="5" fill="white" />
        <rect x="14" y="56" width="50" height="10" rx="5" fill="white" />
        <rect x="14" y="76" width="56" height="6" rx="3" fill="white" opacity="0.7" />
        <rect x="14" y="112" width="48" height="18" rx="9" fill="#16131f" />
      </g>
      <g transform="translate(206 14)">
        <rect width="84" height="150" rx="12" fill="var(--color-accent)" />
        <rect x="20" y="20" width="44" height="54" rx="8" fill="white" />
        <rect x="10" y="88" width="60" height="9" rx="4" fill="white" />
        <rect x="10" y="102" width="44" height="9" rx="4" fill="white" />
        <rect x="10" y="124" width="40" height="14" rx="7" fill="#16131f" />
      </g>
    </svg>
  );
}
