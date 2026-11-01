import { pgTable, text, jsonb, timestamp, serial, integer, doublePrecision, boolean } from "drizzle-orm/pg-core";

// Full analysis result for a channel (or website-only brand), cached 24h.
export const analyses = pgTable("analyses", {
  id: text("id").primaryKey(),
  data: jsonb("data").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// search.list results per brand-name query, cached 24h (search costs 100 quota units).
export const searchCache = pgTable("search_cache", {
  query: text("query").primaryKey(),
  results: jsonb("results").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const quotaLog = pgTable("quota_log", {
  id: serial("id").primaryKey(),
  requestId: text("request_id").notNull(),
  endpoint: text("endpoint").notNull(),
  units: integer("units").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const ideaEvents = pgTable("idea_events", {
  id: serial("id").primaryKey(),
  brand: text("brand").notNull(),
  category: text("category"),
  ideaFormat: text("idea_format").notNull(),
  action: text("action").notNull(), // use | edit | skip
  reason: text("reason"),
  originalText: text("original_text"),
  editedText: text("edited_text"),
  secondsToClick: integer("seconds_to_click"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// Example brands shown on the homepage; filled by `npm run seed`.
export const featuredBrands = pgTable("featured_brands", {
  channelId: text("channel_id").primaryKey(),
  name: text("name").notNull(),
  thumbnail: text("thumbnail"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});


// One row per LLM request, for /api/health and the daily count.
export const llmLog = pgTable("llm_log", {
  id: serial("id").primaryKey(),
  model: text("model").notNull(),
  purpose: text("purpose").notNull(),
  status: text("status").notNull(), // ok | busy | error
  attempts: integer("attempts").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// LLM output keyed by sha256 of model + prompt, so the same input is never sent twice.
export const llmCache = pgTable("llm_cache", {
  inputHash: text("input_hash").primaryKey(),
  purpose: text("purpose").notNull(),
  output: text("output").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// Brand kit per analyzed brand (channel id or web-… id): logo, colors and where they came from.
export const brandKits = pgTable("brand_kits", {
  brandId: text("brand_id").primaryKey(),
  website: text("website"),
  logoUrl: text("logo_url"),
  logoSource: text("logo_source").notNull(), // website | youtube | none
  colors: jsonb("colors").notNull(), // string[] of #rrggbb
  colorSource: text("color_source").notNull(), // website | logo | default | edited
  productSource: text("product_source"), // products.json | sitemap | json-ld | null
  notes: jsonb("notes").notNull(), // { requests, blocked, rateLimited }
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

// Up to 12 real products per brand. Removing a chip sets removed=true; it survives re-reads.
export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  brandId: text("brand_id").notNull(),
  position: integer("position").notNull(),
  name: text("name").notNull(),
  price: doublePrecision("price"),
  currency: text("currency").notNull(),
  imageUrl: text("image_url"),
  url: text("url"),
  source: text("source").notNull(),
  removed: boolean("removed").notNull().default(false),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
