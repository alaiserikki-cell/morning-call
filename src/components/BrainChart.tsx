"use client";

import { LineChart, Line, XAxis, YAxis, Tooltip, ResponsiveContainer, ReferenceArea, CartesianGrid } from "recharts";
import { REGIONS, BRAIN_NOTE, type BrainResult } from "@/lib/brain";

export default function BrainChart({ r }: { r: BrainResult }) {
  const data = r.times.map((t, i) => {
    const row: Record<string, number> = { t: Math.round(t * 10) / 10 };
    for (const reg of REGIONS) {
      const series = r.regions[reg.key];
      if (series) row[reg.key] = series[i];
    }
    return row;
  });
  const present = REGIONS.filter((reg) => r.regions[reg.key]?.length);
  return (
    <div>
      <div className="h-44 w-full">
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 6, right: 8, bottom: 0, left: -18 }}>
            <CartesianGrid stroke="#f1ecf3" vertical={false} />
            <XAxis dataKey="t" tick={{ fontSize: 10, fill: "#6b6578" }} tickFormatter={(v) => `${v}s`} />
            <YAxis tick={{ fontSize: 10, fill: "#6b6578" }} tickFormatter={(v: number) => v.toFixed(2)} />
            <Tooltip formatter={(v) => (typeof v === "number" ? v.toFixed(3) : String(v))} labelFormatter={(l) => `${l}s`} contentStyle={{ borderRadius: 10, fontSize: 12 }} />
            {r.lowest_window && <ReferenceArea x1={r.lowest_window.start} x2={r.lowest_window.end} fill="#16131f" fillOpacity={0.06} />}
            {present.map((reg) => (
              <Line key={reg.key} type="monotone" dataKey={reg.key} name={reg.label} stroke={reg.color} strokeWidth={2} dot={false} isAnimationActive={false} />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-1 flex flex-wrap gap-3 text-[11px] text-muted">
        {present.map((reg) => (
          <span key={reg.key} className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full" style={{ background: reg.color }} />
            {reg.label}
          </span>
        ))}
        {r.lowest_window && <span className="flex items-center gap-1"><span className="h-2 w-3 rounded-sm bg-ink/10" />lowest 3s</span>}
      </div>
      <p className="mt-2 text-[11px] leading-snug text-muted">{BRAIN_NOTE}</p>
    </div>
  );
}
