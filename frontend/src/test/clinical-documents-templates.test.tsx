import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { ClinicalDocumentPreview } from "@/components/ClinicalDocumentPreview/ClinicalDocumentPreview";
import {
  CLINIC_IDENTITY,
  composeStructuredCertificateText,
  numberToPortugueseWords,
  resolveDocumentTemplate,
} from "@/lib/clinic-identity";

describe("Utilitários de documentos clínicos em papel timbrado", () => {
  it("converte dias de repouso para extenso em português", () => {
    expect(numberToPortugueseWords(1)).toBe("um");
    expect(numberToPortugueseWords(3)).toBe("três");
    expect(numberToPortugueseWords(15)).toBe("quinze");
    expect(numberToPortugueseWords(21)).toBe("vinte e um");
    expect(numberToPortugueseWords(100)).toBe("cem");
    expect(numberToPortugueseWords(135)).toBe("cento e trinta e cinco");
  });

  it("resolve corretamente os 4 modelos visuais a partir do tipo", () => {
    expect(resolveDocumentTemplate("receituario")).toBe("receituario_simples");
    expect(resolveDocumentTemplate("laudo")).toBe("receituario_simples");
    expect(resolveDocumentTemplate("encaminhamento")).toBe("receituario_simples");
    expect(resolveDocumentTemplate("solicitacao_exame")).toBe("receituario_simples");
    expect(resolveDocumentTemplate("receituario_controle_especial")).toBe(
      "receituario_controle_especial",
    );
    expect(resolveDocumentTemplate("atestado")).toBe("atestado_medico");
    expect(resolveDocumentTemplate("atestado_comparecimento")).toBe("atestado_comparecimento");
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

describe("ClinicalDocumentPreview — 4 padrões visuais", () => {
  it("renderiza o Modelo 1 (Receituário Simples) com cabeçalho, corpo, assinatura e rodapé da clínica", () => {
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

    expect(screen.getByText(CLINIC_IDENTITY.name)).toBeInTheDocument();
    expect(screen.getByText("Receituário Simples")).toBeInTheDocument();
    expect(screen.getByText("Ana Clara")).toBeInTheDocument();
    expect(screen.getByText(/Dipirona 500mg/)).toBeInTheDocument();
    expect(screen.getByText("Assinatura e Carimbo do Médico")).toBeInTheDocument();
    expect(screen.getByText(new RegExp(CLINIC_IDENTITY.address))).toBeInTheDocument();
  });

  it("renderiza o Modelo 2 (Controle Especial) com alternância entre 1ª e 2ª via e quadros de comprador e fornecedor", () => {
    render(
      <ClinicalDocumentPreview
        type="receituario_controle_especial"
        content="1. Clonazepam 0,5mg"
        patientName="Carlos Alberto"
        doctorName="Dra. Camila Calazans"
        doctorCrm="CRM-GO 22334"
        pdfSettings={{
          patient_address: "Quadra 09 Lote 10",
          include_second_via: true,
          second_via_layout: "separate_pages",
          buyer_info: { name: "Maria Alberto", rg: "998877", city: "Planaltina", uf: "GO" },
        }}
      />,
    );

    expect(screen.getByText("RECEITUÁRIO DE CONTROLE ESPECIAL")).toBeInTheDocument();
    expect(screen.getByText("1ª VIA - FARMÁCIA")).toBeInTheDocument();
    expect(screen.getByText("Identificação do Comprador")).toBeInTheDocument();
    expect(screen.getByText("Identificação do Fornecedor")).toBeInTheDocument();
    expect(screen.getByText("Quadra 09 Lote 10")).toBeInTheDocument();
    expect(screen.getByText("Maria Alberto")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("tab", { name: /2ª Via/i }));
    expect(screen.getByText("2ª VIA - PACIENTE")).toBeInTheDocument();
  });

  it("renderiza o Modelo 3 (Atestado Médico) com dias por extenso e CID autorizado", () => {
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

    expect(screen.getByText("ATESTADO MÉDICO")).toBeInTheDocument();
    expect(screen.getByText("Beatriz Lima")).toBeInTheDocument();
    expect(screen.getByText("dois")).toBeInTheDocument();
    expect(screen.getByText("M54.5")).toBeInTheDocument();
    expect(screen.getByText("Planaltina-GO,")).toBeInTheDocument();
  });

  it("renderiza o Modelo 4 (Atestado de Comparecimento) com período e assinatura", () => {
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

    expect(screen.getByText("Atestado de Comparecimento")).toBeInTheDocument();
    expect(screen.getByText("Lucas Rocha")).toBeInTheDocument();
    expect(screen.getByText("08:00 às 10:30")).toBeInTheDocument();
    expect(screen.getByText("Assinatura e Carimbo do Médico")).toBeInTheDocument();
  });
});
