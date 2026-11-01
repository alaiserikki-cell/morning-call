// Display formatting only; every value passed in comes from code, not the LLM.

export function fmtNum(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  // Indian-style compact units, since the audience is Indian brands.
  if (n >= 1e7) return `${trim(n / 1e7)} Cr`;
  if (n >= 1e5) return `${trim(n / 1e5)} L`;
  if (n >= 1e3) return `${trim(n / 1e3)}K`;
  return String(Math.round(n));
}

const trim = (x: number) => (x >= 100 ? Math.round(x).toString() : x.toFixed(1).replace(/\.0$/, ""));

export function fmtPct(n: number | null | undefined, digits = 1): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${(n * 100).toFixed(digits)}%`;
}

export function fmtLift(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—";
  return `${n.toFixed(n >= 10 ? 0 : 1)}×`;
}

export function fmtDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return m >= 60 ? `${Math.floor(m / 60)}h ${m % 60}m` : `${m}:${String(s).padStart(2, "0")}`;
}

/** Price as stored in the brand kit; ₹ only when the store said INR. */
export function fmtPrice(price: number | null | undefined, currency: string) {
  if (price == null) return null;
  const n = price.toLocaleString("en-IN", { maximumFractionDigits: 2 });
  return currency === "INR" ? `₹${n}` : currency ? `${currency} ${n}` : n;
}

/** Proxied through our own origin so creatives can be exported as PNG. */
export const proxied = (url: string | null | undefined) => (url ? `/api/img?u=${encodeURIComponent(url)}` : null);

/** Black or white text, whichever reads better on this background. */
export function textOn(hex: string) {
  const n = parseInt(hex.replace("#", ""), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.4 ? "#16131f" : "#ffffff";
}
