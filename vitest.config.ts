import { defineConfig } from "vitest/config";
import tsconfigPaths from "vite-tsconfig-paths";

export default defineConfig({
  plugins: [tsconfigPaths()],
  test: {
    environment: "jsdom",
    // The first test of a file that opens the whole editor also loads it: over 5 s on a busy machine.
    testTimeout: 15_000,
    include: ["src/**/*.test.{ts,tsx}", "supabase/tests/**/*.test.ts"],
  },
});
