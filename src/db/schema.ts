import { pgTable, text, jsonb, timestamp, serial, integer, doublePrecision, boolean, primaryKey } from "drizzle-orm/pg-core";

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

// One generation of 6 cards (one LLM call). Phase 4's "Get the next 6" adds batches.
export const cardBatches = pgTable("card_batches", {
  id: text("id").primaryKey(),
  brandId: text("brand_id").notNull(),
  plan: jsonb("plan"), // BatchPlan used for this batch (mix, default chips, what was learned)
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const cards = pgTable("cards", {
  id: text("id").primaryKey(),
  batchId: text("batch_id").notNull(),
  brandId: text("brand_id").notNull(),
  position: integer("position").notNull(),
  type: text("type").notNull(), // reel_idea | static_ad | product_photo | title_fix
  patternId: text("pattern_id").notNull(),
  patternName: text("pattern_name").notNull(),
  content: jsonb("content").notNull(), // current version; validated in code
  evidence: jsonb("evidence").notNull().default([]), // real video IDs, checked against the analysis
  confidence: text("confidence").notNull(), // computed in code
  effort: text("effort").notNull(), // computed in code
  tags: jsonb("tags").notNull().default([]), // e.g. ["single-hit"]
  status: text("status").notNull().default("pending"), // pending | approved | skipped
  version: integer("version").notNull().default(1),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// Every version of a card: generated, improved, and the three remix options (picked or not).
export const cardVersions = pgTable("card_versions", {
  id: serial("id").primaryKey(),
  cardId: text("card_id").notNull(),
  version: integer("version"), // null for remix options that weren't picked
  source: text("source").notNull(), // generated | improve | remix-option
  content: jsonb("content").notNull(),
  evidence: jsonb("evidence"),
  confidence: text("confidence"),
  effort: text("effort"),
  tags: jsonb("tags"),
  chips: jsonb("chips"),
  note: text("note"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const cardEvents = pgTable("card_events", {
  id: serial("id").primaryKey(),
  brandId: text("brand_id").notNull(),
  cardId: text("card_id"),
  category: text("category"),
  cardType: text("card_type").notNull(),
  action: text("action").notNull(), // approve | improve | remix | skip
  chips: jsonb("chips"),
  reason: text("reason"),
  originalText: text("original_text"),
  finalText: text("final_text"),
  secondsToDecide: integer("seconds_to_decide"),
  viewerId: text("viewer_id"),
  shareToken: text("share_token"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// A shareable feed: /f/[token] shows one batch's cards to a brand team, no login.
export const shareLinks = pgTable("share_links", {
  token: text("token").primaryKey(),
  brandId: text("brand_id").notNull(),
  batchId: text("batch_id").notNull(),
  opens: integer("opens").notNull().default(0),
  firstOpenedAt: timestamp("first_opened_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// Optional name and role a viewer gives on first visit (viewer id lives in a cookie).
export const viewers = pgTable("viewers", {
  id: text("id").primaryKey(),
  name: text("name"),
  role: text("role"), // founder | marketing lead | content | agency | other
  shareToken: text("share_token"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// End-of-feed survey on shared links.
export const feedback = pgTable("feedback", {
  id: serial("id").primaryKey(),
  shareToken: text("share_token"),
  brandId: text("brand_id").notNull(),
  category: text("category"),
  viewerId: text("viewer_id"),
  weekly: text("weekly"), // yes | maybe | no
  payFor: text("pay_for"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

// A client's brief: problem statement, facts checked against it, questions and later insights.
// No login: the random id is the access key, and owner_id only lists a browser's own projects.
export const clientProjects = pgTable("client_projects", {
  id: text("id").primaryKey(),
  ownerId: text("owner_id"),
  clientName: text("client_name").notNull(),
  statement: text("statement").notNull(),
  brief: jsonb("brief").notNull(), // summary, goals, facts, assumptions
  questions: jsonb("questions").notNull(), // Question[]
  answerToken: text("answer_token").notNull(), // the client's link; shows questions only
  appId: text("app_id"), // linked company analysis
  datasets: jsonb("datasets").notNull().default({}), // aggregates only; raw files stay in the browser
  insights: jsonb("insights"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const clientAnswers = pgTable(
  "client_answers",
  {
    projectId: text("project_id").notNull(),
    questionId: text("question_id").notNull(),
    answer: text("answer").notNull(),
    source: text("source").notNull(), // typed | client-link | csv | pasted-text
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.projectId, t.questionId] })],
);
