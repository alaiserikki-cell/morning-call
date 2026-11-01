import { and, asc, eq } from "drizzle-orm";
import { db, schema } from "@/db";
import { crawlWebsite, type BrandInfo, type Product } from "./website";

export const DEFAULT_COLORS = ["#1f1d24", "#f4f1ec"]; // neutral ink + paper when nothing is found

export type KitProduct = Product & { id: number | null; removed: boolean; source: string };

export type BrandKit = {
  brandId: string;
  website: string | null;
  logoUrl: string | null;
  logoSource: "website" | "youtube" | "none";
  colors: string[];
  colorSource: "website" | "logo" | "default" | "edited";
  productSource: string | null;
  products: KitProduct[]; // includes removed ones, so the strip can show what was taken out
  notes: { requests: number; blocked: boolean; rateLimited: boolean; logoLight?: boolean };
};

export const activeProducts = (kit: BrandKit | null) => (kit?.products ?? []).filter((p) => !p.removed);

/** 2–3 distinct, non-neutral colors from an image, by counting coarse color buckets. */
async function colorsFromImage(url: string): Promise<string[]> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return [];
    const sharp = (await import("sharp")).default;
    const { data } = await sharp(Buffer.from(await res.arrayBuffer())).resize(32, 32, { fit: "cover" }).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const buckets = new Map<string, { n: number; r: number; g: number; b: number }>();
    for (let i = 0; i < data.length; i += 3) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      const spread = Math.max(r, g, b) - Math.min(r, g, b);
      if (spread < 24 && (r > 180 || r < 40)) continue; // skip near white, pale greys/beiges, near black
      const key = `${r >> 5}-${g >> 5}-${b >> 5}`;
      const e = buckets.get(key) ?? { n: 0, r: 0, g: 0, b: 0 };
      buckets.set(key, { n: e.n + 1, r: e.r + r, g: e.g + g, b: e.b + b });
    }
    const hex = (v: number) => Math.round(v).toString(16).padStart(2, "0");
    const picked: { r: number; g: number; b: number }[] = [];
    for (const e of [...buckets.values()].filter((e) => e.n >= 8).sort((a, b) => b.n - a.n)) {
      const c = { r: e.r / e.n, g: e.g / e.n, b: e.b / e.n };
      // Neighbouring buckets of one shade (e.g. two reds) count once.
      if (picked.some((p) => Math.hypot(p.r - c.r, p.g - c.g, p.b - c.b) < 60)) continue;
      picked.push(c);
      if (picked.length === 3) break;
    }
    return picked.map((c) => `#${hex(c.r)}${hex(c.g)}${hex(c.b)}`);
  } catch (e) {
    console.error("logo color read failed", e);
    return [];
  }
}

/** True when the logo is mostly light (e.g. white, made for a dark header), so it needs a dark tile. */
async function logoIsLight(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return false;
    const sharp = (await import("sharp")).default;
    const { data } = await sharp(Buffer.from(await res.arrayBuffer())).resize(32, 32, { fit: "inside" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    let sum = 0;
    let n = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 128) continue; // transparent pixels don't count
      sum += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
      n++;
    }
    return n > 0 && sum / n > 200;
  } catch {
    return false;
  }
}

export async function loadKit(brandId: string): Promise<BrandKit | null> {
  if (!db) return null;
  const [k] = await db.select().from(schema.brandKits).where(eq(schema.brandKits.brandId, brandId)).limit(1);
  if (!k) return null;
  const rows = await db.select().from(schema.products).where(eq(schema.products.brandId, brandId)).orderBy(asc(schema.products.position));
  return {
    brandId,
    website: k.website,
    logoUrl: k.logoUrl,
    logoSource: k.logoSource as BrandKit["logoSource"],
    colors: k.colors as string[],
    colorSource: k.colorSource as BrandKit["colorSource"],
    productSource: k.productSource,
    notes: k.notes as BrandKit["notes"],
    products: rows.map((r) => ({ id: r.id, name: r.name, type: "", tags: [], price: r.price, currency: r.currency, imageUrl: r.imageUrl, url: r.url, removed: r.removed, source: r.source })),
  };
}

/**
 * Builds and stores the kit from a website read. Products the user removed stay removed
 * (matched by name), and edited colors are kept.
 */
export async function saveKit(brandId: string, info: BrandInfo | null, fallbackLogo: string | null): Promise<BrandKit> {
  const prev = await loadKit(brandId).catch(() => null);
  const logoUrl = info?.logoUrl ?? prev?.logoUrl ?? fallbackLogo ?? null;
  const logoSource: BrandKit["logoSource"] = info?.logoUrl ? "website" : prev?.logoUrl ? prev.logoSource : fallbackLogo ? "youtube" : "none";

  let colors: string[];
  let colorSource: BrandKit["colorSource"];
  if (prev?.colorSource === "edited") [colors, colorSource] = [prev.colors, "edited"];
  else if (info?.colors.length) [colors, colorSource] = [info.colors, "website"];
  else {
    const fromLogo = logoUrl ? await colorsFromImage(logoUrl) : [];
    [colors, colorSource] = fromLogo.length ? [fromLogo, "logo"] : [DEFAULT_COLORS, "default"];
  }

  const removedNames = new Set((prev?.products ?? []).filter((p) => p.removed).map((p) => p.name.toLowerCase()));
  const found = info?.products ?? [];
  // A re-read that finds nothing keeps the products we already had.
  const keepPrev = !found.length && !!prev?.products.length;
  const kit: BrandKit = {
    brandId,
    website: info?.url ?? prev?.website ?? null,
    logoUrl,
    logoSource,
    colors,
    colorSource,
    productSource: keepPrev ? prev!.productSource : (info?.productSource ?? null),
    notes: { requests: info?.requests ?? 0, blocked: info?.blocked ?? false, rateLimited: info?.rateLimited ?? false, logoLight: logoUrl ? await logoIsLight(logoUrl) : false },
    products: keepPrev
      ? prev!.products
      : found.map((p) => ({ ...p, id: null, removed: removedNames.has(p.name.toLowerCase()), source: info?.productSource ?? "website" })),
  };

  if (db) {
    const row = { website: kit.website, logoUrl, logoSource, colors, colorSource, productSource: kit.productSource, notes: kit.notes, updatedAt: new Date() };
    await db.insert(schema.brandKits).values({ brandId, ...row }).onConflictDoUpdate({ target: schema.brandKits.brandId, set: row });
    if (!keepPrev) {
      await db.delete(schema.products).where(eq(schema.products.brandId, brandId));
      if (kit.products.length)
        await db.insert(schema.products).values(
          kit.products.map((p, i) => ({ brandId, position: i, name: p.name, price: p.price, currency: p.currency, imageUrl: p.imageUrl, url: p.url, source: p.source, removed: p.removed })),
        );
    }
  }
  return (await loadKit(brandId).catch(() => null)) ?? kit;
}

/** Kit for an analysis: the stored one if it has products, otherwise built from this website read. */
export async function ensureKit(brandId: string, info: BrandInfo | null, fallbackLogo: string | null) {
  const existing = await loadKit(brandId).catch(() => null);
  if (existing && activeProducts(existing).length) return existing;
  return saveKit(brandId, info, fallbackLogo);
}

/** "Paste your website or a product link": re-reads only the brand kit step. */
export async function rereadKit(brandId: string, url: string, fallbackLogo: string | null) {
  const info = await crawlWebsite(url);
  return saveKit(brandId, info, fallbackLogo);
}

export async function setProductRemoved(brandId: string, productId: number, removed: boolean) {
  if (!db) return;
  await db.update(schema.products).set({ removed }).where(and(eq(schema.products.id, productId), eq(schema.products.brandId, brandId)));
}

export async function setColors(brandId: string, colors: string[]) {
  if (!db) return;
  await db.update(schema.brandKits).set({ colors, colorSource: "edited", updatedAt: new Date() }).where(eq(schema.brandKits.brandId, brandId));
}
