import { neon } from "@neondatabase/serverless";
import { drizzle } from "drizzle-orm/neon-http";
import * as schema from "./schema";

type Db = ReturnType<typeof drizzle<typeof schema>>;

function connect(): Db | null {
  // Private mode: a database file on this computer. It never opens the cloud database.
  if (process.env.MC_PRIVATE === "1") {
    const cache = globalThis as unknown as { __mcPrivateDb?: Db };
    if (!cache.__mcPrivateDb) {
      /* eslint-disable @typescript-eslint/no-require-imports */
      const { PGlite } = require("@electric-sql/pglite");
      const local = require("drizzle-orm/pglite");
      /* eslint-enable @typescript-eslint/no-require-imports */
      cache.__mcPrivateDb = local.drizzle(new PGlite(process.env.MC_PRIVATE_DATA), { schema }) as Db;
    }
    return cache.__mcPrivateDb;
  }
  // The DB is optional at runtime: without DATABASE_URL the app still analyzes,
  // it just doesn't cache or log.
  return process.env.DATABASE_URL ? drizzle(neon(process.env.DATABASE_URL), { schema }) : null;
}

export const db = connect();

export { schema };
