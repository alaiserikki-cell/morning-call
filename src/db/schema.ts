import { pgTable, text, jsonb, timestamp, serial, integer } from "drizzle-orm/pg-core";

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

// Real TRIBE v2 outputs keyed by sha256 of the spoken script, so a known script
// shows its brain check without calling the GPU worker (e.g. results computed on Colab).
export const brainResults = pgTable("brain_results", {
  textHash: text("text_hash").primaryKey(),
  result: jsonb("result").notNull(),
  source: text("source").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
