import { money, type Row } from "./clinic";
async function loadLogoDataUrl(): Promise<string | null> {
  try {
    const response = await fetch("/calazans-logo.png");
    if (!response.ok) return null;
    const blob = await response.blob();
    return await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : null);
      reader.onerror = () => resolve(null);
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
export async function cashPdf(closing: Row, transactions: Row[], demo: boolean) {
  const { jsPDF } = await import("jspdf");
  const { default: autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF();
  const logo = await loadLogoDataUrl();
  doc.setFillColor(10, 47, 63);
  doc.rect(0, 0, 210, 28, "F");
  doc.setFillColor(217, 172, 94);
  doc.rect(0, 28, 210, 1.2, "F");
  if (logo) {
    doc.addImage(logo, "PNG", 12, 4, 24, 19.5);
  }
  doc.setFontSize(16);
  doc.setTextColor(242, 246, 248);
  doc.text("Calazans Medicina e Diagnóstico", logo ? 40 : 14, 15);
  doc.setFontSize(9);
  doc.setTextColor(229, 188, 116);
  doc.text(`Fechamento de caixa · ${String(closing["closing_date"])}`, logo ? 40 : 14, 22);
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(10);
  doc.text(
    `Registrado em: ${String(closing["created_at"] ?? new Date().toLocaleString("pt-BR"))}`,
    14,
    37,
  );
  if (demo) doc.text("DEMONSTRAÇÃO — DADOS FICTÍCIOS", 14, 44);
  let y = demo ? 51 : 44;
  for (const category of ["Laboratorial", "Clínico", "Imagem"]) {
    const items = transactions.filter((r) => r["financial_category"] === category);
    autoTable(doc, {
      startY: y,
      head: [[category, "Paciente", "Procedimento", "Pagamento", "Valor"]],
      body: items.map((r) => [
        category,
        String(r["patient_name"] ?? "—"),
        String(r["procedure_name"] ?? "—"),
        String(r["payment_method"]),
        money(r["amount"]),
      ]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [10, 47, 63], textColor: [242, 246, 248] },
      margin: { bottom: 18 },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 8;
  }
  const cash = Number(closing["system_total_cash"] ?? 0),
    card = Number(closing["system_total_card"] ?? 0);
  autoTable(doc, {
    startY: y,
    head: [["Resumo financeiro", "Sistema", "Conferido", "Diferença"]],
    body: [
      [
        "Dinheiro",
        money(cash),
        money(closing["declared_cash"]),
        money(Number(closing["declared_cash"]) - cash),
      ],
      [
        "Cartão",
        money(card),
        money(closing["declared_card"]),
        money(Number(closing["declared_card"]) - card),
      ],
      [
        "Total geral",
        money(cash + card),
        money(Number(closing["declared_cash"]) + Number(closing["declared_card"])),
        "",
      ],
      ...["Laboratorial", "Clínico", "Imagem"].map((c) => [
        c,
        money(
          transactions
            .filter((r) => r["financial_category"] === c)
            .reduce((n, r) => n + Number(r["amount"]), 0),
        ),
        "",
        "",
      ]),
    ],
    styles: { fontSize: 9 },
    headStyles: { fillColor: [10, 47, 63], textColor: [242, 246, 248] },
  });
  y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 30;
  if (y > 250) {
    doc.addPage();
    y = 45;
  }
  doc.line(20, y, 100, y);
  doc.line(115, y, 195, y);
  doc.setFontSize(9);
  doc.text("Funcionário Responsável pelo Fechamento", 20, y + 6);
  doc.text(String(closing["closed_by_name"] ?? ""), 20, y + 12);
  doc.text("Gerente da Clínica", 115, y + 6);
  doc.save(`fechamento-${String(closing["closing_date"])}.pdf`);
}

export interface ClinicalPdfInput {
  title: string;
  typeLabel: string;
  content: string;
  issuedAt?: string | null;
  patientName: string;
  patientCpf?: string | null;
  doctorName: string;
  doctorCrm?: string | null;
  doctorSpecialty?: string | null;
}

export async function clinicalDocumentPdf(input: ClinicalPdfInput) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const logo = await loadLogoDataUrl();

  // Clean white header with logo and clinic text only (no background fill, no gold stripe)
  if (logo) {
    doc.addImage(logo, "PNG", 14, 10, 22, 18);
  }

  const textX = logo ? 41 : 14;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(10, 47, 63);
  doc.text("Calazans Medicina e Diagnóstico", textX, 18);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(100, 116, 139);
  doc.text("Ultrassonografia · Exames Laboratoriais · Consultas Especializadas · (61) 3637-3733", textX, 24);

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(14, 32, 196, 32);

  // Document type & title
  doc.setTextColor(10, 47, 63);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text(input.typeLabel.toUpperCase(), 14, 42);

  doc.setFontSize(14);
  doc.text(input.title, 14, 49);

  // Patient metadata box
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 54, 182, 18, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text("PACIENTE:", 18, 61);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(15, 23, 42);
  doc.text(input.patientName, 40, 61);

  const issuedStr = input.issuedAt
    ? new Date(input.issuedAt).toLocaleDateString("pt-BR")
    : new Date().toLocaleDateString("pt-BR");

  doc.setFont("helvetica", "bold");
  doc.setTextColor(71, 85, 105);
  doc.text("DATA DE EMISSÃO:", 134, 61);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(15, 23, 42);
  doc.text(issuedStr, 168, 61);

  if (input.patientCpf) {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(71, 85, 105);
    doc.text("CPF:", 18, 68);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    doc.text(input.patientCpf, 40, 68);
  }

  // Body content with automatic page wrap
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(15, 23, 42);

  const lines = doc.splitTextToSize(input.content || "", 180) as string[];
  let cursorY = 84;
  for (const line of lines) {
    if (cursorY > 245) {
      doc.addPage();
      cursorY = 24;
    }
    doc.text(line, 15, cursorY);
    cursorY += 6;
  }

  // Doctor Signature Block (Name + CRM + Specialty)
  const sigY = Math.max(cursorY + 24, 245);
  const finalSigY = sigY > 268 ? (doc.addPage(), 60) : sigY;

  doc.setDrawColor(10, 47, 63);
  doc.line(62, finalSigY, 148, finalSigY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(10, 47, 63);
  doc.text(input.doctorName, 105, finalSigY + 6, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const crmLine = [input.doctorCrm, input.doctorSpecialty].filter(Boolean).join(" · ");
  if (crmLine) {
    doc.text(crmLine, 105, finalSigY + 11, { align: "center" });
  }

  const safeSlug = input.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  doc.save(`${safeSlug || "documento-clinico"}.pdf`);
}
