import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // the money logic runs anywhere; the backend tests run in the same edge runtime Convex functions use
    environment: "edge-runtime",
    server: { deps: { inline: ["convex-test"] } },
    include: ["convex/**/*.test.ts", "src/**/*.test.ts"],
  },
});
