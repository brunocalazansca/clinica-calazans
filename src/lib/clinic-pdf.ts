import { money, type Row } from "./clinic";
export async function cashPdf(closing: Row, transactions: Row[], demo: boolean) {
  const { jsPDF } = await import("jspdf");
  const { default: autoTable } = await import("jspdf-autotable");
  const doc = new jsPDF();
  doc.setFontSize(17);
  doc.setTextColor(15, 118, 110);
  doc.text("Calazans Medicina e Diagnóstico", 14, 20);
  doc.setTextColor(30, 41, 59);
  doc.setFontSize(11);
  doc.text(`Fechamento de caixa · ${String(closing["closing_date"])}`, 14, 29);
  doc.text(
    `Registrado em: ${String(closing["created_at"] ?? new Date().toLocaleString("pt-BR"))}`,
    14,
    36,
  );
  if (demo) doc.text("DEMONSTRAÇÃO — DADOS FICTÍCIOS", 14, 43);
  let y = demo ? 50 : 43;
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
      headStyles: { fillColor: [15, 118, 110] },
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
    headStyles: { fillColor: [15, 118, 110] },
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
