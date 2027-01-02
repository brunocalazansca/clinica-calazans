import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ClinicalDocumentPreview } from "@/components/ClinicalDocumentPreview/ClinicalDocumentPreview";

describe("ClinicalDocumentPreview XSS escaping", () => {
  it("renders script and HTML event-handler payloads strictly as escaped text nodes", () => {
    const xssPayload = "<script>window.__xss=1</script><img src=x onerror=alert(1)>";

    const { container } = render(
      <ClinicalDocumentPreview
        type="receituario"
        title={`Receita ${xssPayload}`}
        content={`Prescrição < 100 mg/dL · ${xssPayload}`}
        patientName={`Paciente ${xssPayload}`}
        doctorName={`Dr. Teste ${xssPayload}`}
        doctorCrm="CRM-GO 12345"
        issuedAt="2027-01-02T10:00:00Z"
        clinic={{ logoUrl: "javascript:alert(1)" }}
      />,
    );

    // Zero injected <script> tags or onerror attributes in the rendered DOM
    expect(container.querySelectorAll("script")).toHaveLength(0);
    expect(container.querySelectorAll("[onerror]")).toHaveLength(0);

    // Logo img src was sanitized back to safe local fallback instead of javascript: URI
    const imgs = Array.from(container.querySelectorAll("img"));
    expect(imgs.length).toBeGreaterThan(0);
    for (const img of imgs) {
      expect(img.getAttribute("src")).toBe("/calazans-logo.png");
    }

    // Legitimate clinical notation and literal escaped text are preserved
    expect(container.textContent).toContain("Prescrição < 100 mg/dL");
    expect(container.textContent).toContain("<script>window.__xss=1</script>");
  });
});
