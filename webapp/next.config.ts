import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Every page here reads live DB state per request (today's entries, report
  // rollups, check-in status) — nothing should be cached across requests.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
