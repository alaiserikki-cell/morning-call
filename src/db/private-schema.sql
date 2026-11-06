CREATE TABLE "analyses" (
	"id" text PRIMARY KEY NOT NULL,
	"data" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "brand_kits" (
	"brand_id" text PRIMARY KEY NOT NULL,
	"website" text,
	"logo_url" text,
	"logo_source" text NOT NULL,
	"colors" jsonb NOT NULL,
	"color_source" text NOT NULL,
	"product_source" text,
	"notes" jsonb NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "card_batches" (
	"id" text PRIMARY KEY NOT NULL,
	"brand_id" text NOT NULL,
	"plan" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "card_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"brand_id" text NOT NULL,
	"card_id" text,
	"category" text,
	"card_type" text NOT NULL,
	"action" text NOT NULL,
	"chips" jsonb,
	"reason" text,
	"original_text" text,
	"final_text" text,
	"seconds_to_decide" integer,
	"viewer_id" text,
	"share_token" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "card_versions" (
	"id" serial PRIMARY KEY NOT NULL,
	"card_id" text NOT NULL,
	"version" integer,
	"source" text NOT NULL,
	"content" jsonb NOT NULL,
	"evidence" jsonb,
	"confidence" text,
	"effort" text,
	"tags" jsonb,
	"chips" jsonb,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "cards" (
	"id" text PRIMARY KEY NOT NULL,
	"batch_id" text NOT NULL,
	"brand_id" text NOT NULL,
	"position" integer NOT NULL,
	"type" text NOT NULL,
	"pattern_id" text NOT NULL,
	"pattern_name" text NOT NULL,
	"content" jsonb NOT NULL,
	"evidence" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"confidence" text NOT NULL,
	"effort" text NOT NULL,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"version" integer DEFAULT 1 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "client_answers" (
	"project_id" text NOT NULL,
	"question_id" text NOT NULL,
	"answer" text NOT NULL,
	"source" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "client_answers_project_id_question_id_pk" PRIMARY KEY("project_id","question_id")
);

CREATE TABLE "client_projects" (
	"id" text PRIMARY KEY NOT NULL,
	"owner_id" text,
	"client_name" text NOT NULL,
	"statement" text NOT NULL,
	"brief" jsonb NOT NULL,
	"questions" jsonb NOT NULL,
	"answer_token" text NOT NULL,
	"app_id" text,
	"datasets" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"insights" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "featured_brands" (
	"channel_id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"thumbnail" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "feedback" (
	"id" serial PRIMARY KEY NOT NULL,
	"share_token" text,
	"brand_id" text NOT NULL,
	"category" text,
	"viewer_id" text,
	"weekly" text,
	"pay_for" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "idea_events" (
	"id" serial PRIMARY KEY NOT NULL,
	"brand" text NOT NULL,
	"category" text,
	"idea_format" text NOT NULL,
	"action" text NOT NULL,
	"reason" text,
	"original_text" text,
	"edited_text" text,
	"seconds_to_click" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "llm_cache" (
	"input_hash" text PRIMARY KEY NOT NULL,
	"purpose" text NOT NULL,
	"output" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "llm_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"model" text NOT NULL,
	"purpose" text NOT NULL,
	"status" text NOT NULL,
	"attempts" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "products" (
	"id" serial PRIMARY KEY NOT NULL,
	"brand_id" text NOT NULL,
	"position" integer NOT NULL,
	"name" text NOT NULL,
	"price" double precision,
	"currency" text NOT NULL,
	"image_url" text,
	"url" text,
	"source" text NOT NULL,
	"removed" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "quota_log" (
	"id" serial PRIMARY KEY NOT NULL,
	"request_id" text NOT NULL,
	"endpoint" text NOT NULL,
	"units" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "search_cache" (
	"query" text PRIMARY KEY NOT NULL,
	"results" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "share_links" (
	"token" text PRIMARY KEY NOT NULL,
	"brand_id" text NOT NULL,
	"batch_id" text NOT NULL,
	"opens" integer DEFAULT 0 NOT NULL,
	"first_opened_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

CREATE TABLE "viewers" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text,
	"role" text,
	"share_token" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);

