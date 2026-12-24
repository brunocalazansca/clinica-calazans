export function clinicHead(title: string, description: string) {
  return {
    meta: [
      { title: `${title} · Calazans Medicina e Diagnóstico` },
      { name: "description", content: description },
      { property: "og:title", content: `${title} · Calazans Medicina e Diagnóstico` },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  };
}
