import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // These load files at runtime, so they must not be bundled.
  serverExternalPackages: ["google-play-scraper", "app-store-scraper", "@electric-sql/pglite"],
  // Private mode keeps its own build, so it can't mix with the public site's.
  ...(process.env.MC_PRIVATE_DIST === "1" ? { distDir: ".next-private" } : {}),
};

export default nextConfig;
