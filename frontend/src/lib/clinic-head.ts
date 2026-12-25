const BRAND_NAME = "Calazans Medicina e Diagnóstico";

export function clinicHead(title: string, description: string) {
  const fullTitle = title ? `${title} · ${BRAND_NAME}` : BRAND_NAME;
  return {
    meta: [
      { title: fullTitle },
      { name: "description", content: description },
      { property: "og:title", content: fullTitle },
      { property: "og:description", content: description },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  };
}
