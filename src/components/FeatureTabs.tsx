"use client";

import { useState } from "react";

const TABS = [
  { key: "read", label: "Channel read-out", title: "See which videos pull above their weight", body: "Each upload gets a lift score against the channel's own median, split by Shorts and long-form. Top five and bottom five, with thumbnails that open on YouTube.", art: <ArtBars /> },
  { key: "why", label: "Working / not working", title: "Three things working, three that aren't", body: "Each point cites at least two real videos from your channel. A point that can't be traced back to a video is dropped before you see it.", art: <ArtSplit /> },
  { key: "ideas", label: "Campaign ideas", title: "Three ideas you could shoot this week", body: "A hook written for the first three seconds, a 30–45 second script, the product it features and how much of it your own data backs.", art: <ArtCards /> },
  { key: "brain", label: "Brain check", title: "Compare ideas before you shoot them", body: "A research model predicts average brain response to each script over time. Spot the idea with the strongest opening and the stretch that goes flat.", art: <ArtWave /> },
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
function ArtWave() {
  return (
    <svg viewBox="0 0 320 180" className="w-full">
      <path d="M10 120 C 50 40, 80 40, 110 90 S 170 150, 200 110 S 260 60, 310 80" fill="none" stroke="var(--color-accent)" strokeWidth="4" strokeLinecap="round" />
      <path d="M10 130 C 60 100, 90 120, 130 110 S 200 70, 240 120 S 290 140, 310 120" fill="none" stroke="#c8b8e8" strokeWidth="3" strokeLinecap="round" />
      <rect x="150" y="20" width="60" height="150" rx="8" fill="#16131f" opacity="0.05" />
    </svg>
  );
}
