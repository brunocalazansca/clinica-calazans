import path from "node:path";
import { pathToFileURL } from "node:url";
import { defineConfig, loadEnv, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";

const srcDir = path.resolve(__dirname, "./src");

const FORBIDDEN_VITE_SECRET_PATTERN =
  /^VITE_.*(SECRET|PRIVATE|SERVICE_ROLE|PASSWORD|APP_KEY|AWS_ACCESS_KEY|CLIENT_SECRET)/i;

function enforceNoFrontendSecrets(): Plugin {
  return {
    name: "calazans-no-frontend-secrets",
    configResolved(resolved) {
      const loaded = loadEnv(resolved.mode, resolved.envDir || process.cwd(), "VITE_");
      const allKeys = new Set([...Object.keys(loaded), ...Object.keys(process.env)]);
      for (const key of allKeys) {
        if (FORBIDDEN_VITE_SECRET_PATTERN.test(key)) {
          throw new Error(
            `[SECURITY] Variável sensível "${key}" não pode usar o prefixo VITE_ pois seria exposta no bundle público do navegador.`,
          );
        }
      }
    },
  };
}

export default defineConfig({
  envPrefix: ["VITE_"],
  plugins: [
    enforceNoFrontendSecrets(),
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      virtualRouteConfig: {
        type: "root",
        file: "Root/Root.tsx",
        children: [
          { type: "index", file: "Index/Index.tsx" },
          { type: "route", path: "/atendimento", file: "Queue/Queue.tsx" },
          { type: "route", path: "/prontuarios", file: "Visits/Visits.tsx" },
          {
            type: "route",
            path: "/documentos-clinicos",
            file: "ClinicalDocuments/ClinicalDocuments.tsx",
          },
          { type: "route", path: "/revisoes", file: "Reviews/Reviews.tsx" },
          { type: "route", path: "/medicamentos", file: "Medications/Medications.tsx" },
          { type: "route", path: "/entrar", file: "Login/Login.tsx" },
          { type: "route", path: "/redefinir-senha", file: "ResetPassword/ResetPassword.tsx" },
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
  server: {
    proxy: {
      "/api": {
        target: "http://localhost:8000",
        changeOrigin: true,
      },
    },
  },
  build: {
    sourcemap: false,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return undefined;
          if (id.includes("jspdf") || id.includes("html2canvas") || id.includes("qrcode"))
            return "pdf-vendor";
          if (id.includes("framer-motion")) return "motion-vendor";
          if (id.includes("@tanstack")) return "tanstack-vendor";
          if (id.includes("@radix-ui")) return "radix-vendor";
          if (id.includes("lucide-react")) return "icons-vendor";
          if (id.includes("react-dom") || id.includes("/react/")) return "react-vendor";
          return undefined;
        },
      },
    },
  },
});
