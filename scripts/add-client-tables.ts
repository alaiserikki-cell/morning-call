import "./load-env";
import { neon } from "@neondatabase/serverless";

// Additive only: creates the two client tables and touches nothing else.
async function main() {
  const sql = neon(process.env.DATABASE_URL!);
  await sql`CREATE TABLE IF NOT EXISTS client_projects (
    id text PRIMARY KEY, owner_id text, client_name text NOT NULL, statement text NOT NULL,
    brief jsonb NOT NULL, questions jsonb NOT NULL, answer_token text NOT NULL, app_id text,
    datasets jsonb NOT NULL DEFAULT '{}', insights jsonb,
    created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now())`;
  await sql`CREATE UNIQUE INDEX IF NOT EXISTS client_projects_token ON client_projects (answer_token)`;
  await sql`CREATE TABLE IF NOT EXISTS client_answers (
    project_id text NOT NULL, question_id text NOT NULL, answer text NOT NULL, source text NOT NULL,
    updated_at timestamptz NOT NULL DEFAULT now(), PRIMARY KEY (project_id, question_id))`;
  console.log("client tables ready");
}
main();
