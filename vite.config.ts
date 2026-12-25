import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import tsconfigPaths from "vite-tsconfig-paths";
import { tanstackRouter } from "@tanstack/router-plugin/vite";

// The production CSP forbids inline scripts. Vite's dev server injects one (React Fast Refresh),
// so only the local dev server relaxes script-src; builds keep the strict policy.
const devInlineScripts = (): Plugin => ({
  name: "mindora-dev-csp",
  apply: "serve",
  transformIndexHtml: (html) =>
    html.replace("script-src 'self' ", "script-src 'self' 'unsafe-inline' "),
});

export default defineConfig({
  base: "./",
  plugins: [
    // Must run before react(): generates src/routeTree.gen.ts and splits each route into its own chunk.
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    react(),
    tailwindcss(),
    tsconfigPaths(),
    devInlineScripts(),
  ],
  // The voice of "Ouvir resumo" runs in a worker that finds its files by import.meta.url.
  worker: { format: "es" },
  optimizeDeps: { exclude: ["onnxruntime-web"] },
  build: {
    outDir: "dist/client",
    emptyOutDir: true,
    rollupOptions: {
      output: {
        // By folder, not by entry: with entries, React itself ended up inside the editor's chunk and
        // every page had to download the editor's engine.
        manualChunks: (id) => {
          const name = id.split("node_modules/").pop() ?? "";
          if (!id.includes("node_modules/")) return;
          if (/^(react|react-dom|scheduler|use-sync-external-store|zustand)\//.test(name))
            return "react";
          if (name.startsWith("@tanstack/")) return "router";
          if (name.startsWith("@supabase/")) return "supabase";
          if (/^(reactflow|@reactflow|d3-[a-z]+|classcat)\//.test(name)) return "reactflow";
        },
      },
    },
  },
});
