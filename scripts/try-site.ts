// Website-only end-to-end check: npx tsx scripts/try-site.ts https://brand.com
import "./load-env";
import { getAnalysis, websiteId } from "@/lib/analyze";

const url = process.argv[2];
const t0 = Date.now();
getAnalysis(websiteId(url), null, { fresh: true }).then((a) => {
  console.log(`${((Date.now() - t0) / 1000).toFixed(1)}s mode=${a.mode} brand=${a.brandName}`);
  console.log("site:", JSON.stringify({ pages: a.website?.pagesFetched, shopify: a.website?.isShopify, products: a.website?.products.length, cats: a.website?.categories.slice(0, 4), price: a.website?.priceRange, yt: a.website?.youtubeLinks.slice(0, 2), tone: a.website?.toneWords.slice(0, 6) }));
  console.log("llmError:", a.llmError);
  for (const i of a.llm?.ideas ?? []) console.log(`- [${i.format} | ${i.confidence}] ${i.name} | product: ${i.product}\n  hook: ${i.hook}\n  script: ${i.script.slice(0, 160)}…`);
  process.exit(0);
});
