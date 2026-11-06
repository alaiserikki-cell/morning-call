// npm run private: runs the site on this computer only, with a local AI and a local database.
// Cloud keys are blanked so .env.local can't supply them. It rebuilds by itself when the code has changed.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, mkdirSync, rmSync, statSync, readdirSync } from "node:fs";
import path from "node:path";
import { PGlite } from "@electric-sql/pglite";

const MODEL = process.env.LOCAL_MODEL || "granite4.1:3b";
const PORT = process.env.PORT || "3100";
const root = process.cwd();
const data = path.join(root, ".private-data", "db");
const next = path.join(root, "node_modules", "next", "dist", "bin", "next");

// npm run private -- --wipe: erases all private data, including traces a normal delete leaves in database logs.
if (process.argv.includes("--wipe")) {
  rmSync(path.join(root, ".private-data"), { recursive: true, force: true });
  console.log("All private data on this computer has been erased.");
  process.exit(0);
}

if (/onedrive|dropbox|google drive/i.test(data)) {
  console.error(`This folder syncs to the cloud, so private data would leave this computer:\n${data}\nMove the project out of it first.`);
  process.exit(1);
}

let models;
try {
  models = await (await fetch("http://127.0.0.1:11434/api/tags")).json();
} catch {
  console.error("Ollama isn't running. Open the Ollama app, then run this again.");
  process.exit(1);
}
if (!models.models?.some((m) => m.name === MODEL)) {
  console.error(`The model ${MODEL} isn't installed. Run: ollama pull ${MODEL}`);
  process.exit(1);
}

mkdirSync(data, { recursive: true });
const pg = new PGlite(data);
const { rows } = await pg.query("SELECT to_regclass('public.client_projects') AS t");
if (!rows[0].t) {
  await pg.exec(readFileSync(path.join(root, "src", "db", "private-schema.sql"), "utf8").replaceAll("--> statement-breakpoint", ""));
  console.log("Created the local database.");
}
await pg.close();

const shared = { ...process.env, MC_PRIVATE_DIST: "1", NEXT_PUBLIC_MC_PRIVATE: "1", NEXT_TELEMETRY_DISABLED: "1", DATABASE_URL: "", NEON_API_KEY: "", GEMINI_API_KEY: "", VERCEL_OIDC_TOKEN: "" };

const buildId = path.join(root, ".next-private", "BUILD_ID");
const newest = (dir) => readdirSync(dir, { withFileTypes: true }).reduce((t, e) => {
  const p = path.join(dir, e.name);
  return Math.max(t, e.isDirectory() ? newest(p) : statSync(p).mtimeMs);
}, 0);

if (process.argv.includes("--rebuild") || !existsSync(buildId) || newest(path.join(root, "src")) > statSync(buildId).mtimeMs) {
  console.log("Building private mode. This happens once and takes a few minutes…");
  const b = spawnSync(process.execPath, [next, "build"], { stdio: "inherit", env: shared });
  if (b.status !== 0) process.exit(b.status ?? 1);
}

console.log(`\nPrivate mode: http://127.0.0.1:${PORT}  (only this computer can open it)\nAI: ${MODEL} on this computer. Press Ctrl+C to stop.\n`);
const server = spawn(process.execPath, [next, "start", "-H", "127.0.0.1", "-p", PORT], {
  stdio: "inherit",
  env: { ...shared, MC_PRIVATE: "1", MC_PRIVATE_DATA: data, LOCAL_MODEL: MODEL, LLM_MODEL: MODEL },
});
server.on("exit", (code) => process.exit(code ?? 0));
