import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ClinicalDocumentPreview } from "@/components/ClinicalDocumentPreview/ClinicalDocumentPreview";
import {
  CLINIC_IDENTITY,
  PRESCRIPTION_COPIES,
  composeStructuredCertificateText,
  formatDoctorCrm,
  numberToPortugueseWords,
  resolveDocumentTemplate,
  resolvePrescriptionCopies,
  type ClinicalDocumentType,
} from "@/lib/clinic-identity";
import { buildClinicalDocumentPdfDoc } from "@/lib/clinicalDocumentPdf";

function getPageText(doc: { internal: { pages: unknown[] } }, pageNumber: number): string {
  const page = doc.internal.pages[pageNumber];
  return Array.isArray(page) ? page.join("\n") : String(page ?? "");
}

describe("Utilitários de documentos clínicos em papel timbrado", () => {
  it("padroniza o CRM nos documentos emitidos no formato CRM-UF NÚMERO (ex.: CRM-GO 12345)", () => {
    expect(formatDoctorCrm("CRM-GO 12345")).toBe("CRM-GO 12345");
    expect(formatDoctorCrm("CRM - GO 12345")).toBe("CRM-GO 12345");
    expect(formatDoctorCrm("CRM: GO 12345")).toBe("CRM-GO 12345");
    expect(formatDoctorCrm("CRM/GO 12345")).toBe("CRM-GO 12345");
    expect(formatDoctorCrm("12345-GO")).toBe("CRM-GO 12345");
    expect(formatDoctorCrm("GO 12345")).toBe("CRM-GO 12345");
    expect(formatDoctorCrm("12345")).toBe("CRM-GO 12345");
    expect(formatDoctorCrm("CRM 12345")).toBe("CRM-GO 12345");
    expect(formatDoctorCrm("CRM-DF 44556")).toBe("CRM-DF 44556");
    expect(formatDoctorCrm("")).toBe("");
    expect(formatDoctorCrm(null)).toBe("");
  });

  it("converte dias de repouso para extenso em português", () => {
    expect(numberToPortugueseWords(1)).toBe("um");
    expect(numberToPortugueseWords(3)).toBe("três");
    expect(numberToPortugueseWords(15)).toBe("quinze");
    expect(numberToPortugueseWords(21)).toBe("vinte e um");
    expect(numberToPortugueseWords(100)).toBe("cem");
    expect(numberToPortugueseWords(135)).toBe("cento e trinta e cinco");
  });

  it("resolve corretamente os 4 modelos visuais e as 2 vias obrigatórias apenas para receituários", () => {
    expect(resolveDocumentTemplate("receituario")).toBe("receituario_simples");
    expect(resolveDocumentTemplate("laudo")).toBe("receituario_simples");
    expect(resolveDocumentTemplate("encaminhamento")).toBe("receituario_simples");
    expect(resolveDocumentTemplate("solicitacao_exame")).toBe("receituario_simples");
    expect(resolveDocumentTemplate("receituario_controle_especial")).toBe(
      "receituario_controle_especial",
    );
    expect(resolveDocumentTemplate("atestado")).toBe("atestado_medico");
    expect(resolveDocumentTemplate("atestado_comparecimento")).toBe("atestado_comparecimento");

    expect(resolvePrescriptionCopies("receituario")).toEqual(PRESCRIPTION_COPIES);
    expect(resolvePrescriptionCopies("receituario_controle_especial")).toEqual(PRESCRIPTION_COPIES);
    expect(resolvePrescriptionCopies("atestado")).toEqual([]);
    expect(resolvePrescriptionCopies("atestado_comparecimento")).toEqual([]);
    expect(resolvePrescriptionCopies("laudo")).toEqual([]);
    expect(resolvePrescriptionCopies("encaminhamento")).toEqual([]);
    expect(resolvePrescriptionCopies("solicitacao_exame")).toEqual([]);
  });

  it("compõe o texto estruturado para atestado médico e comparecimento", () => {
    const med = composeStructuredCertificateText("atestado", "Maria Silva", {
      attendance_date: "2026-12-29",
      attendance_time: "09:15",
      rest_days: 3,
      rest_days_text: "três",
      authorize_cid: true,
      cid_code: "J06.9",
    });
    expect(med).toContain("Maria Silva");
    expect(med).toContain("29/12/2026 às 09:15 horas");
    expect(med).toContain("3 (três) dias de repouso");
    expect(med).toContain("CID.: J06.9");

    const comp = composeStructuredCertificateText("atestado_comparecimento", "João Pedro", {
      attendance_date: "2026-12-29",
      attendance_period: "Matutino",
    });
    expect(comp).toContain("João Pedro");
    expect(comp).toContain("29/12/2026");
    expect(comp).toContain("Matutino");
  });
});

describe("ClinicalDocumentPreview — folha única na tela e aviso discreto de 2 vias", () => {
  it("renderiza Receituário Simples em 1 única folha na tela com aviso sutil de 2 vias", () => {
    render(
      <ClinicalDocumentPreview
        type="receituario"
        title="Receituário Simples"
        content="1. Dipirona 500mg — 1 comp. 6/6h"
        patientName="Ana Clara"
        doctorName="Dr. Ricardo Calazans"
        doctorCrm="CRM-DF 12345"
        doctorSpecialty="Clínica Médica"
      />,
    );

    expect(screen.getAllByTestId("clinical-document-sheet")).toHaveLength(1);
    expect(screen.getByTestId("two-via-notice")).toHaveTextContent(
      "Impressão/PDF em 2 vias: 1ª Farmácia · 2ª Paciente",
    );
    expect(screen.getByText(CLINIC_IDENTITY.name)).toBeInTheDocument();
    expect(screen.getByText("Receituário Simples")).toBeInTheDocument();
    expect(screen.getByText("Ana Clara")).toBeInTheDocument();
    expect(screen.getByText(/Dipirona 500mg/)).toBeInTheDocument();
    expect(screen.getByText("Assinatura e Carimbo do Médico")).toBeInTheDocument();
    expect(screen.getByText("CRM-DF 12345")).toBeInTheDocument();
    expect(screen.queryByText(/Clínica Médica/)).not.toBeInTheDocument();
    expect(screen.getByText(new RegExp(CLINIC_IDENTITY.address))).toBeInTheDocument();
  });

  it("renderiza Receituário de Controle Especial em 1 única folha na tela com aviso sutil de 2 vias e quadros de comprador/fornecedor", () => {
    render(
      <ClinicalDocumentPreview
        type="receituario_controle_especial"
        content="1. Clonazepam 0,5mg"
        patientName="Carlos Alberto"
        doctorName="Dra. Camila Calazans"
        doctorCrm="CRM-GO 22334"
        pdfSettings={{
          patient_address: "Quadra 09 Lote 10",
          buyer_info: { name: "Maria Alberto", rg: "998877", city: "Planaltina", uf: "GO" },
        }}
      />,
    );

    expect(screen.getAllByTestId("clinical-document-sheet")).toHaveLength(1);
    expect(screen.getByTestId("two-via-notice")).toHaveTextContent(
      "Impressão/PDF em 2 vias: 1ª Farmácia · 2ª Paciente",
    );
    expect(screen.queryByRole("tablist")).not.toBeInTheDocument();
    expect(screen.getByText("RECEITUÁRIO DE CONTROLE ESPECIAL")).toBeInTheDocument();
    expect(screen.getByText("Identificação do Comprador")).toBeInTheDocument();
    expect(screen.getByText("Identificação do Fornecedor")).toBeInTheDocument();
    expect(screen.getByText("Quadra 09 Lote 10")).toBeInTheDocument();
    expect(screen.getByText("Maria Alberto")).toBeInTheDocument();
  });

  it("renderiza Atestado Médico em 1 folha e sem aviso de 2 vias", () => {
    render(
      <ClinicalDocumentPreview
        type="atestado"
        content=""
        patientName="Beatriz Lima"
        doctorName="Dr. Ricardo Calazans"
        doctorCrm="CRM-DF 12345"
        pdfSettings={{
          attendance_date: "2026-12-29",
          attendance_time: "14:00",
          rest_days: 2,
          rest_days_text: "dois",
          authorize_cid: true,
          cid_code: "M54.5",
          city_uf: "Planaltina-GO",
        }}
      />,
    );

    expect(screen.getAllByTestId("clinical-document-sheet")).toHaveLength(1);
    expect(screen.queryByTestId("two-via-notice")).not.toBeInTheDocument();
    expect(screen.getByText("ATESTADO MÉDICO")).toBeInTheDocument();
    expect(screen.getByText("Beatriz Lima")).toBeInTheDocument();
    expect(screen.getByText("dois")).toBeInTheDocument();
    expect(screen.getByText("M54.5")).toBeInTheDocument();
    expect(screen.getByText("Planaltina-GO,")).toBeInTheDocument();
  });

  it("renderiza Atestado de Comparecimento em 1 folha e sem aviso de 2 vias", () => {
    render(
      <ClinicalDocumentPreview
        type="atestado_comparecimento"
        content=""
        patientName="Lucas Rocha"
        doctorName="Dra. Helena Silva"
        doctorCrm="CRM-DF 77889"
        pdfSettings={{
          attendance_date: "2026-12-29",
          attendance_period: "08:00 às 10:30",
        }}
      />,
    );

    expect(screen.getAllByTestId("clinical-document-sheet")).toHaveLength(1);
    expect(screen.queryByTestId("two-via-notice")).not.toBeInTheDocument();
    expect(screen.getByText("Atestado de Comparecimento")).toBeInTheDocument();
    expect(screen.getByText("Lucas Rocha")).toBeInTheDocument();
    expect(screen.getByText("08:00 às 10:30")).toBeInTheDocument();
    expect(screen.getByText("Assinatura e Carimbo do Médico")).toBeInTheDocument();
  });
});

describe("buildClinicalDocumentPdfDoc — emissão automática em 2 vias (Farmácia e Paciente)", () => {
  it("gera Receituário Simples em 2 páginas na ordem correta, inclusive para registros legados sem pdfSettings", async () => {
    const { doc } = await buildClinicalDocumentPdfDoc({
      type: "receituario",
      title: "Receituário Simples",
      typeLabel: "Receituário Simples",
      content: "1. Amoxicilina 500mg — 1 cápsula de 8/8h por 7 dias.",
      issuedAt: "2026-12-29T10:00:00Z",
      patientName: "Ana Clara Mendes",
      doctorName: "Dr. Ricardo Calazans",
      doctorCrm: "CRM-DF 12345",
      doctorSpecialty: "Clínica Médica",
      pdfSettings: null,
    });

    expect(doc.getNumberOfPages()).toBe(2);
    const page1 = getPageText(doc, 1);
    const page2 = getPageText(doc, 2);

    expect(page1).toContain("1ª VIA - FARMÁCIA");
    expect(page1).not.toContain("2ª VIA - PACIENTE");
    expect(page1).toContain("Ana Clara Mendes");
    expect(page1).toContain("Amoxicilina 500mg");
    expect(page1).toContain("CRM-DF 12345");
    expect(page1).not.toContain("Clínica Médica");

    expect(page2).toContain("2ª VIA - PACIENTE");
    expect(page2).not.toContain("1ª VIA - FARMÁCIA");
    expect(page2).toContain("Ana Clara Mendes");
    expect(page2).toContain("Amoxicilina 500mg");
    expect(page2).toContain("CRM-DF 12345");
    expect(page2).not.toContain("Clínica Médica");
  });

  it("gera Receituário de Controle Especial sempre em 2 vias, mesmo para registro legado sem include_second_via", async () => {
    const { doc } = await buildClinicalDocumentPdfDoc({
      type: "receituario_controle_especial",
      title: "Receituário de Controle Especial",
      typeLabel: "Receituário de Controle Especial",
      content: "1. Clonazepam 0,5mg — 1 comprimido à noite por 30 dias.",
      issuedAt: "2026-12-29T10:00:00Z",
      patientName: "Carlos Alberto",
      doctorName: "Dra. Camila Calazans",
      doctorCrm: "CRM-GO 22334",
      pdfSettings: {
        patient_address: "Quadra 09 Lote 10",
        include_second_via: false,
      },
    });

    expect(doc.getNumberOfPages()).toBe(2);
    const page1 = getPageText(doc, 1);
    const page2 = getPageText(doc, 2);

    expect(page1).toContain("1ª VIA - FARMÁCIA");
    expect(page1).not.toContain("2ª VIA - PACIENTE");
    expect(page1).toContain("Clonazepam 0,5mg");
    expect(page1).toContain("Identificação do Comprador");

    expect(page2).toContain("2ª VIA - PACIENTE");
    expect(page2).not.toContain("1ª VIA - FARMÁCIA");
    expect(page2).toContain("Clonazepam 0,5mg");
    expect(page2).toContain("Identificação do Comprador");
  });

  it("em prescrição longa multipágina de Receituário Simples repete o rótulo da via correta em todas as páginas sem misturar vias", async () => {
    const longPrescription = Array.from(
      { length: 42 },
      (_, idx) => `${idx + 1}. Medicamento Teste ${idx + 1} — Tomar 1 comprimido via oral a cada 8 horas.`,
    ).join("\n");

    const { doc } = await buildClinicalDocumentPdfDoc({
      type: "receituario",
      title: "Receituário Simples",
      typeLabel: "Receituário Simples",
      content: longPrescription,
      issuedAt: "2026-12-29T10:00:00Z",
      patientName: "Paciente Multipágina",
      doctorName: "Dr. Ricardo Calazans",
      doctorCrm: "CRM-DF 12345",
    });

    const totalPages = doc.getNumberOfPages();
    expect(totalPages).toBeGreaterThanOrEqual(4);
    expect(totalPages % 2).toBe(0);

    const half = totalPages / 2;
    for (let p = 1; p <= half; p++) {
      const txt = getPageText(doc, p);
      expect(txt).toContain("1ª VIA - FARMÁCIA");
      expect(txt).not.toContain("2ª VIA - PACIENTE");
    }
    for (let p = half + 1; p <= totalPages; p++) {
      const txt = getPageText(doc, p);
      expect(txt).toContain("2ª VIA - PACIENTE");
      expect(txt).not.toContain("1ª VIA - FARMÁCIA");
    }
  });

  it("em prescrição longa de Controle Especial pagina automaticamente por via sem truncar medicamentos", async () => {
    const longControlled = Array.from(
      { length: 20 },
      (_, idx) => `${idx + 1}. Psicotrópico Item ${idx + 1} — Uso contínuo conforme orientação.`,
    ).join("\n");

    const { doc } = await buildClinicalDocumentPdfDoc({
      type: "receituario_controle_especial",
      title: "Receituário de Controle Especial",
      typeLabel: "Receituário de Controle Especial",
      content: longControlled,
      issuedAt: "2026-12-29T10:00:00Z",
      patientName: "Paciente Controle Longo",
      doctorName: "Dra. Camila Calazans",
      doctorCrm: "CRM-GO 22334",
      pdfSettings: {
        second_via_layout: "side_by_side",
      },
    });

    expect(doc.getNumberOfPages()).toBe(4);
    expect(getPageText(doc, 1)).toContain("1ª VIA - FARMÁCIA");
    expect(getPageText(doc, 1)).toContain("Psicotrópico Item 1");
    expect(getPageText(doc, 2)).toContain("1ª VIA - FARMÁCIA");
    expect(getPageText(doc, 2)).toContain("Psicotrópico Item 20");
    expect(getPageText(doc, 2)).not.toContain("2ª VIA - PACIENTE");

    expect(getPageText(doc, 3)).toContain("2ª VIA - PACIENTE");
    expect(getPageText(doc, 3)).toContain("Psicotrópico Item 1");
    expect(getPageText(doc, 4)).toContain("2ª VIA - PACIENTE");
    expect(getPageText(doc, 4)).toContain("Psicotrópico Item 20");
    expect(getPageText(doc, 4)).not.toContain("1ª VIA - FARMÁCIA");
  });

  it.each<ClinicalDocumentType>([
    "atestado",
    "atestado_comparecimento",
    "laudo",
    "encaminhamento",
    "solicitacao_exame",
  ])("mantém exatamente 1 única via sem rótulo de farmácia/paciente para %s", async (docType) => {
    const { doc } = await buildClinicalDocumentPdfDoc({
      type: docType,
      title: `Documento ${docType}`,
      typeLabel: docType,
      content: "Conteúdo clínico de teste para documento de via única.",
      issuedAt: "2026-12-29T10:00:00Z",
      patientName: "Maria Oliveira",
      doctorName: "Dr. Ricardo Calazans",
      doctorCrm: "CRM-DF 12345",
      pdfSettings:
        docType === "atestado"
          ? { attendance_date: "2026-12-29", attendance_time: "09:00", rest_days: 2 }
          : docType === "atestado_comparecimento"
            ? { attendance_date: "2026-12-29", attendance_period: "Matutino" }
            : null,
    });

    expect(doc.getNumberOfPages()).toBe(1);
    const page1 = getPageText(doc, 1);
    expect(page1).not.toContain("1ª VIA - FARMÁCIA");
    expect(page1).not.toContain("2ª VIA - PACIENTE");
  });
});
