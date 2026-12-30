import { QueryClient } from "@tanstack/react-query";
import { createRouter, rootRouteId } from "@tanstack/react-router";
import { describe, expect, it } from "vitest";

import { routeTree } from "@/routeTree.gen";

// Match routes without running loaders or rendering: loaders may need a server or
// network the test run lacks, and jsdom never loads the stylesheets React waits on.
describe("App routing", () => {
  it("matches a page for / instead of falling back to not found", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    const matches = router.matchRoutes("/");

    expect(matches.at(-1)?.routeId).not.toBe(rootRouteId);
  });

  it("matches all translated pt-BR routes and does not expose old English or removed routes", () => {
    const router = createRouter({ routeTree, context: { queryClient: new QueryClient() } });

    for (const path of [
      "/atendimento",
      "/prontuarios",
      "/documentos-clinicos",
      "/revisoes",
      "/medicamentos",
      "/entrar",
      "/redefinir-senha",
    ]) {
      const matches = router.matchRoutes(path);
      expect(matches.at(-1)?.routeId).toBe(path);
    }

    for (const removedPath of [
      "/complete-registration",
      "/protocols",
      "/queue",
      "/visits",
      "/clinical-documents",
      "/reviews",
      "/medications",
      "/login",
      "/reset-password",
    ]) {
      const removed = router.matchRoutes(removedPath);
      expect(removed.at(-1)?.routeId).not.toBe(removedPath);
    }
  });
});
