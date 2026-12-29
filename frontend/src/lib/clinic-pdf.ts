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
  for (const category of ["Laboratorial", "Clínico", "Ultrassonografia"]) {
    const items = transactions.filter((r) =>
      category === "Ultrassonografia"
        ? r["financial_category"] === "Ultrassonografia" || r["financial_category"] === "Imagem"
        : r["financial_category"] === category,
    );
    autoTable(doc, {
      startY: y,
      head: [[category, "Paciente", "Procedimento", "Pagamento", "Valor"]],
      body: items.map((r) => [
        category,
        String(r["patient_name"] ?? "—"),
        String(r["procedure_name"] ?? "—"),
        r["payment_method"] === "Dinheiro" ? "Dinheiro ou PIX" : String(r["payment_method"]),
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
        "Dinheiro ou PIX",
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
      ...["Laboratorial", "Clínico", "Ultrassonografia"].map((c) => [
        c,
        money(
          transactions
            .filter((r) =>
              c === "Ultrassonografia"
                ? r["financial_category"] === "Ultrassonografia" ||
                  r["financial_category"] === "Imagem"
                : r["financial_category"] === c,
            )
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

async function generateQrDataUrl(url: string): Promise<string | null> {
  try {
    const QRCode = await import("qrcode");
    return await QRCode.toDataURL(url, {
      width: 180,
      margin: 1,
      color: {
        dark: "#0a2f3f",
        light: "#ffffff",
      },
    });
  } catch {
    return null;
  }
}

export function getDefaultPortalLoginUrl(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/login`;
  }
  return "http://localhost:5173/login";
}

export interface PortalAccessBlockOptions {
  username?: string | null;
  password?: string | null;
  portalUrl?: string;
}

function drawPortalAccessBlock(
  doc: import("jspdf").jsPDF,
  startY: number,
  options: PortalAccessBlockOptions,
  qrDataUrl: string | null,
): number {
  const portalUrl = options.portalUrl || getDefaultPortalLoginUrl();
  const boxX = 14;
  const boxW = 182;
  const boxH = 44;

  // Clean white card with subtle border for crisp printing
  doc.setDrawColor(203, 213, 225);
  doc.setFillColor(255, 255, 255);
  doc.setLineWidth(0.4);
  doc.roundedRect(boxX, startY, boxW, boxH, 2.5, 2.5, "FD");

  const textX = boxX + 5;
  const maxTextW = qrDataUrl ? boxW - 44 : boxW - 10;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(10, 47, 63);
  doc.text("Acesso ao Portal do Paciente (Resultados de Exames)", textX, startY + 7);

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(textX, startY + 9.5, boxX + boxW - (qrDataUrl ? 39 : 5), startY + 9.5);

  // Portal URL
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(71, 85, 105);
  doc.text("Endereço:", textX, startY + 15.5);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(15, 23, 42);
  doc.text(portalUrl, textX + 18, startY + 15.5);

  // Username + CPF hint
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text("Usuário:", textX, startY + 23);
  doc.setFont("courier", "bold");
  doc.setFontSize(11);
  doc.setTextColor(10, 47, 63);
  doc.text(options.username || "Utilize seu CPF cadastrado", textX + 18, startY + 23);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(100, 116, 139);
  doc.text("(Você também pode entrar digitando seu CPF)", textX + 18, startY + 27.5);

  // Password or fallback note
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text("Senha:", textX, startY + 35);

  if (options.password) {
    doc.setFont("courier", "bold");
    doc.setFontSize(12);
    doc.setTextColor(10, 47, 63);
    doc.text(options.password, textX + 18, startY + 35);
  } else {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(51, 65, 85);
    const fallbackLines = doc.splitTextToSize(
      "Utilize a senha entregue no cadastro ou solicite uma nova na recepção.",
      maxTextW - 18,
    ) as string[];
    doc.text(fallbackLines, textX + 18, startY + 34.5);
  }

  // Compact QR Code on the right
  if (qrDataUrl) {
    const qrSize = 29;
    const qrX = boxX + boxW - qrSize - 5;
    const qrY = startY + 5;
    doc.addImage(qrDataUrl, "PNG", qrX, qrY, qrSize, qrSize);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7);
    doc.setTextColor(100, 116, 139);
    doc.text("Aponte a câmera", qrX + qrSize / 2, qrY + qrSize + 4.5, { align: "center" });
  }

  return startY + boxH;
}

export interface PatientPortalProtocolInput {
  patientName: string;
  patientCpf?: string | null;
  username: string;
  password?: string | null;
  portalUrl?: string;
}

export async function patientPortalProtocolPdf(input: PatientPortalProtocolInput) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const portalUrl = input.portalUrl || getDefaultPortalLoginUrl();
  const [logo, qrDataUrl] = await Promise.all([loadLogoDataUrl(), generateQrDataUrl(portalUrl)]);

  // Clean white header with logo and clinic identity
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
  doc.text(
    "Ultrassonografia · Exames Laboratoriais · Consultas Especializadas · (61) 3637-3733",
    textX,
    24,
  );

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(14, 32, 196, 32);

  // Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(10, 47, 63);
  doc.text("PROTOCOLO DE ACESSO", 14, 42);

  doc.setFontSize(14);
  doc.text("Portal do Paciente · Resultados de Exames", 14, 49);

  // Patient metadata box
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 55, 182, 18, 2, 2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  doc.text("PACIENTE:", 18, 62);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(15, 23, 42);
  doc.text(input.patientName, 40, 62);

  doc.setFont("helvetica", "bold");
  doc.setTextColor(71, 85, 105);
  doc.text("EMITIDO EM:", 140, 62);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(15, 23, 42);
  doc.text(new Date().toLocaleDateString("pt-BR"), 166, 62);

  if (input.patientCpf) {
    doc.setFont("helvetica", "bold");
    doc.setTextColor(71, 85, 105);
    doc.text("CPF:", 18, 69);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    doc.text(input.patientCpf, 40, 69);
  }

  // Friendly instructions
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(10, 47, 63);
  doc.text("Como acessar seus resultados de exames:", 14, 84);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.setTextColor(51, 65, 85);
  const steps = [
    "1. Acesse o endereço do portal abaixo pelo celular ou computador, ou aponte a câmera para o QR Code.",
    "2. Clique em \"Entrar com usuário, CPF ou e-mail\" e informe seu Usuário (ou CPF) e a Senha abaixo.",
    "3. Assim que seus laudos forem liberados pela clínica, eles estarão disponíveis para visualização e download.",
  ];
  let stepY = 91;
  for (const step of steps) {
    const wrapped = doc.splitTextToSize(step, 180) as string[];
    doc.text(wrapped, 14, stepY);
    stepY += wrapped.length * 5 + 2;
  }

  // Credentials + QR Code card
  const endY = drawPortalAccessBlock(
    doc,
    stepY + 4,
    {
      username: input.username,
      password: input.password ?? null,
      portalUrl,
    },
    qrDataUrl,
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    "Guarde este comprovante em local seguro. Em caso de perda da senha, solicite uma nova na recepção da clínica.",
    14,
    endY + 9,
  );

  const safeUser = input.username.replace(/[^a-z0-9.-]+/gi, "-") || "paciente";
  doc.save(`protocolo-acesso-${safeUser}.pdf`);
}

export interface ExamRequestProtocolInput {
  patientName: string;
  patientCpf?: string | null;
  patientUsername?: string | null;
  patientPassword?: string | null;
  examTitle: string;
  examTitles?: string[];
  category: string;
  examDate: string;
  doctorName?: string | null;
  status?: string | null;
  notes?: string | null;
  portalUrl?: string;
}

export async function examRequestProtocolPdf(input: ExamRequestProtocolInput) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const portalUrl = input.portalUrl || getDefaultPortalLoginUrl();
  const [logo, qrDataUrl] = await Promise.all([loadLogoDataUrl(), generateQrDataUrl(portalUrl)]);

  // Clean white header with logo and clinic identity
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
  doc.text(
    "Ultrassonografia · Exames Laboratoriais · Consultas Especializadas · (61) 3637-3733",
    textX,
    24,
  );

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.3);
  doc.line(14, 32, 196, 32);

  // Title
  const protocolHeaderFontSize = 10;
  const examListFontSize = protocolHeaderFontSize - 2; // 2 points smaller than "PROTOCOLO DE EXAME"

  doc.setFont("helvetica", "bold");
  doc.setFontSize(protocolHeaderFontSize);
  doc.setTextColor(10, 47, 63);
  doc.text("PROTOCOLO DE EXAME", 14, 42);

  // 1. Patient & Exam metadata box (labels & values strictly aligned vertically)
  const boxY = 47;
  const leftLabelX = 18;
  const leftValueX = 46;
  const rightLabelX = 114;
  const rightValueX = 140;

  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, boxY, 182, 34, 2, 2, "FD");

  const formattedDate = input.examDate.includes("-")
    ? input.examDate.split("-").reverse().join("/")
    : input.examDate;

  const leftRows: Array<[string, string]> = [
    ["PACIENTE:", input.patientName],
    ["CPF:", input.patientCpf || "—"],
    ["MÉDICO:", input.doctorName || "Não informado"],
    ["EMITIDO EM:", new Date().toLocaleString("pt-BR")],
  ];

  const rightRows: Array<[string, string]> = [
    ["DATA:", formattedDate],
    ["CATEGORIA:", input.category],
    ["SITUAÇÃO:", input.status || "Em análise"],
  ];

  doc.setFontSize(9);
  leftRows.forEach(([label, value], idx) => {
    const rowY = boxY + 7 + idx * 7;
    doc.setFont("helvetica", "bold");
    doc.setTextColor(71, 85, 105);
    doc.text(label, leftLabelX, rowY);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    doc.text(value, leftValueX, rowY);
  });

  rightRows.forEach(([label, value], idx) => {
    const rowY = boxY + 7 + idx * 7;
    doc.setFont("helvetica", "bold");
    doc.setTextColor(71, 85, 105);
    doc.text(label, rightLabelX, rowY);
    doc.setFont("helvetica", "normal");
    doc.setTextColor(15, 23, 42);
    doc.text(value, rightValueX, rowY);
  });

  // 2. Portal Access Block + QR Code
  const portalEndY = drawPortalAccessBlock(
    doc,
    boxY + 41,
    {
      username: input.patientUsername ?? null,
      password: input.patientPassword ?? null,
      portalUrl,
    },
    qrDataUrl,
  );

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    "Assim que o laudo for liberado, ele aparecerá automaticamente no seu Portal do Paciente.",
    14,
    portalEndY + 7,
  );

  // 3. List of performed exams (last section, 2pt smaller than header, one below another)
  let listY = portalEndY + 17;
  if (listY > 265) {
    doc.addPage();
    listY = 24;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(protocolHeaderFontSize);
  doc.setTextColor(10, 47, 63);
  doc.text("EXAMES REALIZADOS", 14, listY);
  listY += 5.5;

  const examsList =
    input.examTitles && input.examTitles.length > 0
      ? input.examTitles
      : input.examTitle.includes(" · ")
        ? input.examTitle
            .split(" · ")
            .map((item) => item.trim())
            .filter(Boolean)
        : input.examTitle
            .split(/\r?\n/)
            .map((item) => item.trim())
            .filter(Boolean);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(examListFontSize);
  doc.setTextColor(15, 23, 42);

  for (const item of examsList) {
    const wrapped = doc.splitTextToSize(`• ${item}`, 182) as string[];
    for (const line of wrapped) {
      if (listY > 280) {
        doc.addPage();
        listY = 24;
      }
      doc.text(line, 14, listY);
      listY += 4.5;
    }
  }

  if (input.notes && input.notes.trim()) {
    listY += 4;
    if (listY > 272) {
      doc.addPage();
      listY = 24;
    }
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.setTextColor(71, 85, 105);
    doc.text("OBSERVAÇÕES:", 14, listY);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(15, 23, 42);
    const noteLines = doc.splitTextToSize(input.notes.trim(), 182) as string[];
    doc.text(noteLines, 14, listY + 4.5);
  }

  const safeSlug = input.examTitle
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 36);
  doc.save(`protocolo-exame-${safeSlug || "calazans"}.pdf`);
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
  portalAccess?: PortalAccessBlockOptions | null;
}

export async function clinicalDocumentPdf(input: ClinicalPdfInput) {
  const { jsPDF } = await import("jspdf");
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const portalUrl = input.portalAccess?.portalUrl || getDefaultPortalLoginUrl();
  const [logo, qrDataUrl] = await Promise.all([
    loadLogoDataUrl(),
    input.portalAccess ? generateQrDataUrl(portalUrl) : Promise.resolve(null),
  ]);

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

  // Document type & title (avoid duplicating when title already matches type label)
  const showSeparateTypeLabel =
    input.typeLabel.trim().toLowerCase() !== input.title.trim().toLowerCase();

  doc.setTextColor(10, 47, 63);
  doc.setFont("helvetica", "bold");
  if (showSeparateTypeLabel) {
    doc.setFontSize(10);
    doc.text(input.typeLabel.toUpperCase(), 14, 42);
    doc.setFontSize(14);
    doc.text(input.title, 14, 49);
  } else {
    doc.setFontSize(14);
    doc.text(input.title, 14, 46);
  }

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

  const maxBodyY = input.portalAccess ? 195 : 245;
  const lines = doc.splitTextToSize(input.content || "", 180) as string[];
  let cursorY = 84;
  for (const line of lines) {
    if (cursorY > maxBodyY) {
      doc.addPage();
      cursorY = 24;
    }
    doc.text(line, 15, cursorY);
    cursorY += 6;
  }

  // Doctor Signature Block (Name + CRM + Specialty)
  const targetSigY = input.portalAccess ? Math.max(cursorY + 18, 200) : Math.max(cursorY + 24, 245);
  const sigLimit = input.portalAccess ? 215 : 268;
  const finalSigY = targetSigY > sigLimit ? (doc.addPage(), 50) : targetSigY;

  doc.setDrawColor(10, 47, 63);
  doc.line(62, finalSigY, 148, finalSigY);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.5);
  doc.setTextColor(10, 47, 63);
  doc.text(input.doctorName, 105, finalSigY + 6, { align: "center" });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(71, 85, 105);
  const rawCrm = (input.doctorCrm ?? "").trim();
  const crmLine = rawCrm
    ? /^crm\s*[-:]/i.test(rawCrm)
      ? rawCrm.replace(/^crm\s*:\s*/i, "CRM - ")
      : `CRM - ${rawCrm}`
    : "";
  if (crmLine) {
    doc.text(crmLine, 105, finalSigY + 11, { align: "center" });
  }

  // Optional Patient Portal Access + QR Code Footer (e.g. Exam Requests / Protocols)
  if (input.portalAccess) {
    let portalY = finalSigY + 22;
    if (portalY + 46 > 286) {
      doc.addPage();
      portalY = 24;
    }
    drawPortalAccessBlock(
      doc,
      portalY,
      {
        username: input.portalAccess.username ?? null,
        password: input.portalAccess.password ?? null,
        portalUrl,
      },
      qrDataUrl,
    );
  }

  const safeSlug = input.title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  doc.save(`${safeSlug || "documento-clinico"}.pdf`);
}

export interface ClinicalVisitPdfInput {
  patientName: string;
  patientCpf?: string | null;
  visitDate: string;
  statusLabel: string;
  doctorName: string;
  doctorCrm?: string | null;
  chiefComplaint?: string | null;
  anamnesis?: string | null;
  physicalExam?: string | null;
  diagnosis?: string | null;
  conduct?: string | null;
}

export async function clinicalVisitPdf(input: ClinicalVisitPdfInput) {
  const sections: Array<[string, string | null | undefined]> = [
    ["Queixa Principal", input.chiefComplaint],
    ["Anamnese / História Clínica", input.anamnesis],
    ["Exame Físico", input.physicalExam],
    ["Hipótese Diagnóstica / Diagnóstico", input.diagnosis],
    ["Conduta / Plano Terapêutico", input.conduct],
  ];

  const body = sections
    .filter(([, value]) => Boolean(value && value.trim()))
    .map(([heading, value]) => `${heading.toUpperCase()}\n${(value ?? "").trim()}`)
    .join("\n\n");

  await clinicalDocumentPdf({
    title: `Prontuário de Atendimento (${input.statusLabel})`,
    typeLabel: "Prontuário Clínico",
    content: body || "Sem observações clínicas registradas neste atendimento.",
    issuedAt: `${input.visitDate}T12:00:00`,
    patientName: input.patientName,
    patientCpf: input.patientCpf ?? null,
    doctorName: input.doctorName,
    doctorCrm: input.doctorCrm ?? null,
  });
}
