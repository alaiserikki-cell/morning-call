import { NextResponse } from "next/server";
import { z } from "zod";
import { loadKit, rereadKit, setColors, setProductRemoved } from "@/lib/brandkit";
import { normalizeUrl } from "@/lib/website";
import { getCachedAnalysis } from "@/lib/cache";
import type { Analysis } from "@/lib/analyze";

export const maxDuration = 60;

const BrandId = z.string().min(3).max(200);

// "Paste your website or a product link": re-runs only the brand kit step.
export async function POST(req: Request) {
  const body = z.object({ brandId: BrandId, url: z.string().max(500) }).safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const url = normalizeUrl(body.data.url);
  if (!url) return NextResponse.json({ error: "That doesn't look like a website or product link." }, { status: 400 });
  const analysis = await getCachedAnalysis<Analysis>(body.data.brandId);
  const kit = await rereadKit(body.data.brandId, url, analysis?.channel?.thumbnail ?? null);
  return NextResponse.json(kit);
}

// Edit colors, or remove / restore a product chip.
export async function PATCH(req: Request) {
  const body = z
    .object({
      brandId: BrandId,
      colors: z.array(z.string().regex(/^#[0-9a-f]{6}$/i)).min(1).max(3).optional(),
      product: z.object({ id: z.number().int(), removed: z.boolean() }).optional(),
    })
    .safeParse(await req.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "bad request" }, { status: 400 });
  const { brandId, colors, product } = body.data;
  if (colors) await setColors(brandId, colors.map((c) => c.toLowerCase()));
  if (product) await setProductRemoved(brandId, product.id, product.removed);
  return NextResponse.json(await loadKit(brandId));
}
