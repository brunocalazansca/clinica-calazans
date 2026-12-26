import path from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";

const srcDir = path.resolve(__dirname, "./src");

export default defineConfig({
  plugins: [
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      virtualRouteConfig: {
        type: "root",
        file: "Root/Root.tsx",
        children: [
          { type: "index", file: "Index/Index.tsx" },
          { type: "route", path: "/queue", file: "Queue/Queue.tsx" },
          { type: "route", path: "/visits", file: "Visits/Visits.tsx" },
          {
            type: "route",
            path: "/clinical-documents",
            file: "ClinicalDocuments/ClinicalDocuments.tsx",
          },
          { type: "route", path: "/protocols", file: "Protocols/Protocols.tsx" },
          { type: "route", path: "/reviews", file: "Reviews/Reviews.tsx" },
          { type: "route", path: "/login", file: "Login/Login.tsx" },
          { type: "route", path: "/reset-password", file: "ResetPassword/ResetPassword.tsx" },
          { type: "route", path: "/$module", file: "Module/Module.tsx" },
        ],
      },
    }),
    react(),
    tailwindcss(),
  ],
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
  resolve: {
    alias: {
      "@": srcDir,
    },
  },
});
