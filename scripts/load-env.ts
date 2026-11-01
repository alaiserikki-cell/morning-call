import { config } from "dotenv";

// Imported first by scripts so env vars exist before src modules read them.
config({ path: [".env.local", ".env"], quiet: true });
