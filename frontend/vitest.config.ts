import path from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";

const srcDir = path.resolve(__dirname, "./src");

export default defineConfig({
  plugins: [react()],
  css: {
    preprocessorOptions: {
      scss: {
        importers: [
          {
            findFileUrl(url: string) {
              if (!url.startsWith("@/")) return null;
              return new URL(url.slice(2), `${pathToFileURL(srcDir).href}/`);
            },
          },
        ],
      },
    },
  },
  test: {
    environment: "jsdom",
    globals: true,
    setupFiles: ["./src/test/setup.ts"],
    include: ["src/**/*.{test,spec}.{ts,tsx}"],
  },
  resolve: {
    alias: { "@": srcDir },
  },
});
