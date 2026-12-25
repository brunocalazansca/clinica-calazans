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
