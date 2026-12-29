import type { jsPDF } from "jspdf";
import {
  CLINIC_IDENTITY,
  PRESCRIPTION_COPIES,
  formatDoctorCrm,
  numberToPortugueseWords,
  parseDateParts,
  resolveDocumentTemplate,
  resolvePrescriptionCopies,
  type ClinicalDocumentPdfSettings,
  type ClinicalDocumentType,
  type ClinicIdentityConfig,
} from "./clinic-identity";

export interface PortalAccessBlockOptions {
  username?: string | null;
  password?: string | null;
  portalUrl?: string;
}

export interface ClinicalPdfInput {
  type?: ClinicalDocumentType;
  title: string;
  typeLabel: string;
  content: string;
  issuedAt?: string | null;
  patientName: string;
  patientCpf?: string | null;
  doctorName: string;
  doctorCrm?: string | null;
  doctorSpecialty?: string | null;
  pdfSettings?: ClinicalDocumentPdfSettings | null;
  clinic?: Partial<ClinicIdentityConfig> | null;
  portalAccess?: PortalAccessBlockOptions | null;
}

const BRAND_NAVY: readonly [number, number, number] = [10, 47, 63];
const TEXT_DARK: readonly [number, number, number] = [15, 23, 42];
const TEXT_MUTED: readonly [number, number, number] = [71, 85, 105];
const LINE_SUBTLE: readonly [number, number, number] = [148, 163, 184];
const LINE_LIGHT: readonly [number, number, number] = [203, 213, 225];

async function loadLogoDataUrl(logoUrl: string): Promise<string | null> {
  try {
    const response = await fetch(logoUrl);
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

function getDefaultPortalLoginUrl(): string {
  if (typeof window !== "undefined" && window.location?.origin) {
    return `${window.location.origin}/login`;
  }
  return "http://localhost:5173/login";
}

function resolveClinic(override?: Partial<ClinicIdentityConfig> | null): ClinicIdentityConfig {
  return {
    name: override?.name || CLINIC_IDENTITY.name,
    subtitle: override?.subtitle || CLINIC_IDENTITY.subtitle,
    phone: override?.phone || CLINIC_IDENTITY.phone,
    phones: override?.phones || override?.phone || CLINIC_IDENTITY.phones,
    address: override?.address || CLINIC_IDENTITY.address,
    cityUf: override?.cityUf || CLINIC_IDENTITY.cityUf,
    logoUrl: override?.logoUrl || CLINIC_IDENTITY.logoUrl,
  };
}

function drawUnderlineField(
  doc: jsPDF,
  x: number,
  y: number,
  width: number,
  value?: string | null,
  align: "left" | "center" = "left",
  fontSize = 10,
) {
  doc.setDrawColor(...LINE_SUBTLE);
  doc.setLineWidth(0.28);
  doc.line(x, y + 1.2, x + width, y + 1.2);

  const trimmed = String(value ?? "").trim();
  if (trimmed) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(fontSize);
    doc.setTextColor(...TEXT_DARK);
    const maxW = Math.max(width - 2, 4);
    const clipped = (doc.splitTextToSize(trimmed, maxW) as string[])[0] ?? trimmed;
    if (align === "center") {
      doc.text(clipped, x + width / 2, y, { align: "center" });
    } else {
      doc.text(clipped, x + 1.2, y);
    }
  }
}

function drawStandardHeader(
  doc: jsPDF,
  logo: string | null,
  clinic: ClinicIdentityConfig,
  withDivider: boolean,
  marginX = 16,
  pageW = 210,
): number {
  const logoW = 21;
  const logoH = 17;
  const topY = 12;

  if (logo) {
    doc.addImage(logo, "PNG", marginX, topY, logoW, logoH);
  }

  const textX = logo ? marginX + logoW + 5 : marginX;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15.5);
  doc.setTextColor(...BRAND_NAVY);
  doc.text(clinic.name, textX, topY + 7.5);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_MUTED);
  doc.text(clinic.subtitle, textX, topY + 13.5);

  const bottomY = topY + logoH + 4;
  if (withDivider) {
    doc.setDrawColor(...LINE_SUBTLE);
    doc.setLineWidth(0.35);
    doc.line(marginX, bottomY, pageW - marginX, bottomY);
  }

  return bottomY;
}

function drawInstitutionalFooterBar(
  doc: jsPDF,
  clinic: ClinicIdentityConfig,
  withDivider: boolean,
  marginX = 16,
  pageW = 210,
  pageH = 297,
) {
  const barY = pageH - 22;
  if (withDivider) {
    doc.setDrawColor(...LINE_SUBTLE);
    doc.setLineWidth(0.35);
    doc.line(marginX, barY, pageW - marginX, barY);
  }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_MUTED);
  doc.text(`End.: ${clinic.address}`, pageW / 2, barY + 6, { align: "center" });
  doc.text(`Fones: ${clinic.phones}`, pageW / 2, barY + 11, { align: "center" });
}

function drawDoctorSignature(
  doc: jsPDF,
  centerX: number,
  lineY: number,
  lineWidth: number,
  input: ClinicalPdfInput,
  compact = false,
) {
  doc.setDrawColor(...BRAND_NAVY);
  doc.setLineWidth(0.35);
  doc.line(centerX - lineWidth / 2, lineY, centerX + lineWidth / 2, lineY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(compact ? 7.5 : 8.5);
  doc.setTextColor(...TEXT_MUTED);
  doc.text("Assinatura e Carimbo do Médico", centerX, lineY + (compact ? 3.5 : 4.5), {
    align: "center",
  });

  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 8 : 9.5);
  doc.setTextColor(...BRAND_NAVY);
  doc.text(input.doctorName || "Médico Responsável", centerX, lineY + (compact ? 7.2 : 9.2), {
    align: "center",
  });

  const crmLine = formatDoctorCrm(input.doctorCrm);
  const spec = (input.doctorSpecialty ?? "").trim();
  const credentials = [crmLine, spec].filter(Boolean).join(" · ");
  if (credentials) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(compact ? 7 : 8);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(credentials, centerX, lineY + (compact ? 10.6 : 13.4), { align: "center" });
  }
}

function drawPortalAccessBlock(
  doc: jsPDF,
  startY: number,
  options: PortalAccessBlockOptions,
  qrDataUrl: string | null,
): number {
  const portalUrl = options.portalUrl || getDefaultPortalLoginUrl();
  const boxX = 16;
  const boxW = 178;
  const boxH = 40;

  doc.setDrawColor(...LINE_LIGHT);
  doc.setFillColor(255, 255, 255);
  doc.setLineWidth(0.35);
  doc.roundedRect(boxX, startY, boxW, boxH, 2, 2, "FD");

  const textX = boxX + 5;
  const maxTextW = qrDataUrl ? boxW - 42 : boxW - 10;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(...BRAND_NAVY);
  doc.text("Acesso ao Portal do Paciente (Resultados de Exames)", textX, startY + 6.5);

  doc.setDrawColor(226, 232, 240);
  doc.setLineWidth(0.25);
  doc.line(textX, startY + 9, boxX + boxW - (qrDataUrl ? 37 : 5), startY + 9);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.5);
  doc.setTextColor(...TEXT_MUTED);
  doc.text("Endereço:", textX, startY + 15);
  doc.setFont("helvetica", "normal");
  doc.setTextColor(...TEXT_DARK);
  doc.text(portalUrl, textX + 18, startY + 15);

  doc.setFont("helvetica", "bold");
  doc.setTextColor(...TEXT_MUTED);
  doc.text("Usuário:", textX, startY + 22);
  doc.setFont("courier", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...BRAND_NAVY);
  doc.text(options.username || "Utilize seu CPF cadastrado", textX + 18, startY + 22);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(...TEXT_MUTED);
  const note = options.password
    ? `Senha de acesso: ${options.password}`
    : "Utilize a senha entregue no cadastro ou solicite uma nova na recepção.";
  const noteLines = doc.splitTextToSize(note, maxTextW) as string[];
  doc.text(noteLines, textX, startY + 30);

  if (qrDataUrl) {
    const qrSize = 26;
    const qrX = boxX + boxW - qrSize - 5;
    const qrY = startY + 5;
    doc.addImage(qrDataUrl, "PNG", qrX, qrY, qrSize, qrSize);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    doc.setTextColor(...TEXT_MUTED);
    doc.text("Aponte a câmera", qrX + qrSize / 2, qrY + qrSize + 4, { align: "center" });
  }

  return startY + boxH;
}

/**
 * MODELO 1 — Receituário Simples / Folha Timbrada (single copy drawer; also base for laudo, encaminhamento, solicitacao_exame)
 */
function renderReceituarioSimplesCopy(
  doc: jsPDF,
  logo: string | null,
  clinic: ClinicIdentityConfig,
  input: ClinicalPdfInput,
  qrDataUrl: string | null,
  viaLabel?: string,
) {
  const marginX = 16;
  const pageW = 210;
  const contentW = pageW - marginX * 2;

  const drawPageChrome = () => {
    const headerBottom = drawStandardHeader(doc, logo, clinic, true, marginX, pageW);
    if (viaLabel) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.setTextColor(...BRAND_NAVY);
      doc.text(viaLabel, marginX, headerBottom + 6);
    }
    drawInstitutionalFooterBar(doc, clinic, true, marginX, pageW);
  };

  drawPageChrome();

  let cursorY = viaLabel ? 47 : 44;

  // Title when it is a specific clinical document (laudo / encaminhamento / solicitacao_exame / custom)
  const displayTitle = input.title.trim() || input.typeLabel;
  if (displayTitle) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12.5);
    doc.setTextColor(...BRAND_NAVY);
    doc.text(displayTitle.toUpperCase(), pageW / 2, cursorY, { align: "center" });
    cursorY += 10;
  }

  // Patient identification line
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(...TEXT_DARK);
  doc.text("Paciente:", marginX, cursorY);
  const labelW = doc.getTextWidth("Paciente:") + 2;
  const cpfText = input.patientCpf ? `CPF: ${input.patientCpf}` : "";
  const cpfW = cpfText ? doc.getTextWidth(cpfText) + 8 : 0;
  drawUnderlineField(doc, marginX + labelW, cursorY, contentW - labelW - cpfW, input.patientName, "left", 10);

  if (cpfText) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(9);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(cpfText, pageW - marginX, cursorY, { align: "right" });
  }

  cursorY += 13;

  // Spacious body area with automatic pagination (repeating viaLabel on every continuation page)
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...TEXT_DARK);

  const maxBodyY = input.portalAccess ? 190 : 230;
  const paragraphs = (input.content || "").split("\n");
  for (const para of paragraphs) {
    const wrapped = para.trim() === "" ? [""] : (doc.splitTextToSize(para, contentW) as string[]);
    for (const line of wrapped) {
      if (cursorY > maxBodyY) {
        doc.addPage("a4", "portrait");
        drawPageChrome();
        cursorY = viaLabel ? 47 : 42;
        doc.setFont("helvetica", "normal");
        doc.setFontSize(11);
        doc.setTextColor(...TEXT_DARK);
      }
      if (line !== "") {
        doc.text(line, marginX, cursorY);
      }
      cursorY += 6.2;
    }
  }

  // Date + Signature area above institutional footer
  const dateParts = parseDateParts(input.issuedAt);
  const minSigY = input.portalAccess ? 202 : 244;
  let sigY = Math.max(cursorY + 14, minSigY);
  const sigLimit = input.portalAccess ? 212 : 254;
  if (sigY > sigLimit) {
    doc.addPage("a4", "portrait");
    drawPageChrome();
    sigY = 64;
  }

  // Left: Date
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(...TEXT_DARK);
  doc.text(`Data: ${dateParts.formatted}`, marginX, sigY);

  // Right: Doctor Signature & Stamp
  drawDoctorSignature(doc, pageW - marginX - 44, sigY, 84, input, false);

  // Optional Patient Portal QR Code block (for solicitacao_exame)
  if (input.portalAccess) {
    let portalY = sigY + 20;
    if (portalY + 42 > 272) {
      doc.addPage("a4", "portrait");
      drawPageChrome();
      portalY = viaLabel ? 47 : 44;
    }
    drawPortalAccessBlock(doc, portalY, input.portalAccess, qrDataUrl);
  }
}

function renderReceituarioSimples(
  doc: jsPDF,
  logo: string | null,
  clinic: ClinicIdentityConfig,
  input: ClinicalPdfInput,
  qrDataUrl: string | null,
) {
  const copies = resolvePrescriptionCopies(input.type);
  if (copies.length > 0) {
    copies.forEach((viaLabel, index) => {
      if (index > 0) {
        doc.addPage("a4", "portrait");
      }
      renderReceituarioSimplesCopy(doc, logo, clinic, input, qrDataUrl, viaLabel);
    });
    return;
  }

  renderReceituarioSimplesCopy(doc, logo, clinic, input, qrDataUrl);
}

function wrapControleEspecialLines(
  doc: jsPDF,
  content: string,
  w: number,
  prescLabelW: number,
  fontSize: number,
): string[] {
  doc.setFont("helvetica", "normal");
  doc.setFontSize(fontSize);
  const rawParagraphs = (content || "").split("\n");
  const wrappedPrescLines: string[] = [];
  for (const para of rawParagraphs) {
    if (para.trim() === "") {
      wrappedPrescLines.push("");
    } else {
      const firstLineW = wrappedPrescLines.length === 0 ? Math.max(w - prescLabelW - 2, 20) : Math.max(w - 2, 20);
      const split = doc.splitTextToSize(para, firstLineW) as string[];
      wrappedPrescLines.push(...split);
    }
  }
  return wrappedPrescLines;
}

/**
 * MODELO 2 — Receituário de Controle Especial (single page/half drawer reusable for portrait pages & side-by-side landscape)
 */
function drawControleEspecialCopy(
  doc: jsPDF,
  originX: number,
  originY: number,
  boxW: number,
  boxH: number,
  viaLabel: string,
  logo: string | null,
  clinic: ClinicIdentityConfig,
  input: ClinicalPdfInput,
  compact: boolean,
  prescLinesSlice?: string[],
  continuationInfo?: { pageIndex: number; totalPages: number },
) {
  const s = compact ? 0.72 : 1;
  const padX = compact ? 6 : 14;
  const x0 = originX + padX;
  const w = boxW - padX * 2;
  const xRight = x0 + w;

  let y = originY + (compact ? 7 : 11);

  // Header (2 columns): Logo + Clinic left, Fones & Address right
  const logoW = compact ? 13 : 19;
  const logoH = compact ? 10.5 : 15.5;
  if (logo) {
    doc.addImage(logo, "PNG", x0, y, logoW, logoH);
  }

  const brandX = logo ? x0 + logoW + 3.5 : x0;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 9.5 : 13);
  doc.setTextColor(...BRAND_NAVY);
  const nameLines = doc.splitTextToSize(clinic.name, w * 0.46) as string[];
  doc.text(nameLines, brandX, y + (compact ? 4 : 5.5));

  doc.setFont("helvetica", "normal");
  doc.setFontSize(compact ? 6 : 7.5);
  doc.setTextColor(...TEXT_MUTED);
  const subLines = doc.splitTextToSize(clinic.subtitle, w * 0.46) as string[];
  doc.text(subLines, brandX, y + (compact ? 8.5 : 11.5));

  // Right column: Phones + Address aligned right
  doc.setFont("helvetica", "normal");
  doc.setFontSize(compact ? 6.5 : 8.2);
  doc.setTextColor(...TEXT_DARK);
  const rightColW = w * 0.44;
  const phoneLines = doc.splitTextToSize(`Fones: ${clinic.phones}`, rightColW) as string[];
  const addrLines = doc.splitTextToSize(`End.: ${clinic.address}`, rightColW) as string[];
  doc.text(phoneLines, xRight, y + (compact ? 3.5 : 4.5), { align: "right" });
  doc.text(addrLines, xRight, y + (compact ? 7.5 : 9.5), { align: "right" });

  y += logoH + (compact ? 5.5 : 7.5);

  // Via indicator right below header
  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 7.5 : 8.8);
  doc.setTextColor(...BRAND_NAVY);
  doc.text(viaLabel, x0, y);

  if (continuationInfo && continuationInfo.totalPages > 1) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(compact ? 6.5 : 7.8);
    doc.setTextColor(...TEXT_MUTED);
    doc.text(
      `Página ${continuationInfo.pageIndex + 1} de ${continuationInfo.totalPages}`,
      xRight,
      y,
      { align: "right" },
    );
  }

  y += compact ? 5.5 : 7.5;

  // Title
  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 9.5 : 12);
  doc.setTextColor(...TEXT_DARK);
  doc.text("RECEITUÁRIO DE CONTROLE ESPECIAL", x0, y);

  y += compact ? 6.5 : 9.5;

  // Paciente: (2 lines like reference form)
  const settings = input.pdfSettings ?? {};
  doc.setFont("helvetica", "normal");
  doc.setFontSize(compact ? 8 : 9.8);
  doc.setTextColor(...TEXT_DARK);
  doc.text("Paciente:", x0, y);
  const pacLabelW = doc.getTextWidth("Paciente:") + 2;
  drawUnderlineField(doc, x0 + pacLabelW, y, w - pacLabelW, input.patientName, "left", compact ? 8 : 9.8);

  y += compact ? 5.5 : 7;
  drawUnderlineField(doc, x0, y, w, "", "left", compact ? 8 : 9.8);

  // Endereço:
  y += compact ? 6 : 8;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(compact ? 8 : 9.8);
  doc.setTextColor(...TEXT_DARK);
  doc.text("Endereço:", x0, y);
  const endLabelW = doc.getTextWidth("Endereço:") + 2;
  drawUnderlineField(
    doc,
    x0 + endLabelW,
    y,
    w - endLabelW,
    settings.patient_address ?? "",
    "left",
    compact ? 7.8 : 9.5,
  );

  // Prescrição: ruled horizontal lines
  y += compact ? 6 : 8;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(compact ? 8 : 9.8);
  doc.setTextColor(...TEXT_DARK);
  const prescHeading =
    continuationInfo && continuationInfo.pageIndex > 0 ? "Prescrição (cont.):" : "Prescrição:";
  doc.text(prescHeading, x0, y);
  const prescLabelW = doc.getTextWidth(prescHeading) + 2;

  const lineGap = compact ? 5.8 : 7.6;
  const sigRowY = originY + boxH - (compact ? 58 : 82);
  const availablePrescH = Math.max(sigRowY - y - (compact ? 6 : 10), lineGap * 8);
  const totalLines = Math.max(8, Math.min(15, Math.floor(availablePrescH / lineGap) + 1));

  const wrappedPrescLines =
    prescLinesSlice ??
    wrapControleEspecialLines(doc, input.content || "", w, prescLabelW, compact ? 7.8 : 9.5);

  for (let i = 0; i < totalLines; i++) {
    const lineY = y + i * lineGap;
    const lx = i === 0 ? x0 + prescLabelW : x0;
    const lw = i === 0 ? w - prescLabelW : w;
    doc.setDrawColor(...LINE_SUBTLE);
    doc.setLineWidth(0.25);
    doc.line(lx, lineY + 1.2, lx + lw, lineY + 1.2);

    const textLine = wrappedPrescLines[i];
    if (textLine) {
      doc.setFont("helvetica", "normal");
      doc.setFontSize(compact ? 7.8 : 9.5);
      doc.setTextColor(...TEXT_DARK);
      doc.text(textLine, lx + 1, lineY);
    }
  }

  // Signature row: Data left, Assinatura e Carimbo do Médico right
  const dateParts = parseDateParts(input.issuedAt);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(compact ? 8 : 9.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text("Data:", x0, sigRowY);
  const dataLabelW = doc.getTextWidth("Data:") + 1.5;
  const segW = compact ? 7.5 : 10;
  const yearSegW = compact ? 11 : 14;
  let dx = x0 + dataLabelW;
  drawUnderlineField(doc, dx, sigRowY, segW, dateParts.day, "center", compact ? 7.8 : 9.5);
  dx += segW + 1;
  doc.text("/", dx, sigRowY);
  dx += 2.5;
  drawUnderlineField(doc, dx, sigRowY, segW, dateParts.month, "center", compact ? 7.8 : 9.5);
  dx += segW + 1;
  doc.text("/", dx, sigRowY);
  dx += 2.5;
  drawUnderlineField(doc, dx, sigRowY, yearSegW, dateParts.year, "center", compact ? 7.8 : 9.5);

  const sigLineW = w * 0.52;
  drawDoctorSignature(doc, xRight - sigLineW / 2, sigRowY, sigLineW, input, compact);

  // Bottom 2-column box: Identificação do Comprador (left) + Identificação do Fornecedor (right)
  const boxTopY = sigRowY + (compact ? 14 : 20);
  const colGap = compact ? 5 : 8;
  const colW = (w - colGap) / 2;
  const leftColX = x0;
  const rightColX = x0 + colW + colGap;
  const bottomBoxH = Math.max(originY + boxH - boxTopY - (compact ? 6 : 10), compact ? 36 : 50);

  // Subtle borders around buyer & supplier panels for clean alignment
  doc.setDrawColor(...LINE_LIGHT);
  doc.setLineWidth(0.3);
  doc.roundedRect(leftColX, boxTopY, colW, bottomBoxH, 1.5, 1.5, "S");
  doc.roundedRect(rightColX, boxTopY, colW, bottomBoxH, 1.5, 1.5, "S");

  // Left box: Identificação do Comprador
  const buyer = settings.buyer_info ?? {};
  const bx = leftColX + 3;
  const bw = colW - 6;
  let by = boxTopY + (compact ? 4.5 : 6);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 7.2 : 8.8);
  doc.setTextColor(...BRAND_NAVY);
  doc.text("Identificação do Comprador", leftColX + colW / 2, by, { align: "center" });

  const bStep = compact ? 5.2 : 7.2;
  by += compact ? 5 : 6.8;

  const drawBuyerRow = (label: string, val?: string) => {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(compact ? 6.8 : 8.2);
    doc.setTextColor(...TEXT_DARK);
    doc.text(label, bx, by);
    const lw = doc.getTextWidth(label) + 1.5;
    drawUnderlineField(doc, bx + lw, by, bw - lw, val ?? "", "left", compact ? 6.8 : 8.2);
    by += bStep;
  };

  drawBuyerRow("Nome:", buyer.name);
  drawUnderlineField(doc, bx, by - 0.5, bw, "", "left", compact ? 6.8 : 8.2);
  by += bStep - 0.5;
  drawBuyerRow("Identidade (RG):", buyer.rg);
  drawBuyerRow("End.:", buyer.address);

  // Cidade + UF on same line
  doc.setFont("helvetica", "normal");
  doc.setFontSize(compact ? 6.8 : 8.2);
  doc.setTextColor(...TEXT_DARK);
  doc.text("Cidade:", bx, by);
  const cidLw = doc.getTextWidth("Cidade:") + 1.5;
  const ufBlockW = compact ? 15 : 21;
  drawUnderlineField(doc, bx + cidLw, by, bw - cidLw - ufBlockW - 2, buyer.city ?? "", "left", compact ? 6.8 : 8.2);
  const ufX = bx + bw - ufBlockW;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(compact ? 6.8 : 8.2);
  doc.setTextColor(...TEXT_DARK);
  doc.text("UF:", ufX, by);
  const ufLw = doc.getTextWidth("UF:") + 1.2;
  drawUnderlineField(doc, ufX + ufLw, by, ufBlockW - ufLw, buyer.uf ?? "", "center", compact ? 6.8 : 8.2);
  by += bStep;

  drawBuyerRow("Telefone:", buyer.phone);

  // Right box: Identificação do Fornecedor
  const rx = rightColX + 3;
  const rw = colW - 6;
  const ryHead = boxTopY + (compact ? 4.5 : 6);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(compact ? 7.2 : 8.8);
  doc.setTextColor(...BRAND_NAVY);
  doc.text("Identificação do Fornecedor", rightColX + colW / 2, ryHead, { align: "center" });

  // Bottom of Supplier box: Pharmacist signature + Date
  const pharmLineY = boxTopY + bottomBoxH - (compact ? 7.5 : 10);
  const pharmSigW = rw * 0.6;
  doc.setDrawColor(...LINE_SUBTLE);
  doc.setLineWidth(0.28);
  doc.line(rx, pharmLineY, rx + pharmSigW, pharmLineY);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(compact ? 6.2 : 7.5);
  doc.setTextColor(...TEXT_MUTED);
  doc.text("Assinatura do farmacêutico", rx + pharmSigW / 2, pharmLineY + (compact ? 3.2 : 4), {
    align: "center",
  });

  // Data ___/___/___ on bottom right of supplier box
  const pDateX = rx + pharmSigW + 3;
  const pDateW = rw - pharmSigW - 3;
  const pSeg = (pDateW - 4) / 3;
  doc.setDrawColor(...LINE_SUBTLE);
  doc.line(pDateX, pharmLineY, pDateX + pSeg, pharmLineY);
  doc.text("/", pDateX + pSeg + 0.6, pharmLineY - 0.3);
  doc.line(pDateX + pSeg + 2, pharmLineY, pDateX + pSeg * 2 + 2, pharmLineY);
  doc.text("/", pDateX + pSeg * 2 + 2.6, pharmLineY - 0.3);
  doc.line(pDateX + pSeg * 2 + 4, pharmLineY, pDateX + pDateW, pharmLineY);

  doc.text("Data", pDateX + pDateW / 2, pharmLineY + (compact ? 3.2 : 4), { align: "center" });

  void s;
}

function renderReceituarioControleEspecial(
  doc: jsPDF,
  logo: string | null,
  clinic: ClinicIdentityConfig,
  input: ClinicalPdfInput,
  useLandscapeSideBySide: boolean,
) {
  if (useLandscapeSideBySide) {
    // Landscape A4 (297 x 210mm) — 1ª Via left, 2ª Via right
    const halfW = 297 / 2;
    drawControleEspecialCopy(
      doc,
      0,
      0,
      halfW,
      210,
      PRESCRIPTION_COPIES[0],
      logo,
      clinic,
      input,
      true,
    );

    // Subtle dashed vertical cut guide
    doc.setDrawColor(...LINE_LIGHT);
    doc.setLineWidth(0.25);
    for (let cy = 8; cy < 202; cy += 4) {
      doc.line(halfW, cy, halfW, Math.min(cy + 2, 202));
    }

    drawControleEspecialCopy(
      doc,
      halfW,
      0,
      halfW,
      210,
      PRESCRIPTION_COPIES[1],
      logo,
      clinic,
      input,
      true,
    );
    return;
  }

  // Portrait A4 — Always emits complete 1ª VIA - FARMÁCIA (1..N pages), then complete 2ª VIA - PACIENTE (1..N pages)
  const w = 210 - 14 * 2;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.8);
  const prescLabelW = doc.getTextWidth("Prescrição:") + 2;
  const allWrapped = wrapControleEspecialLines(doc, input.content || "", w, prescLabelW, 9.5);
  const linesPerPage = 14;
  const chunks: string[][] = [];
  if (allWrapped.length === 0) {
    chunks.push([]);
  } else {
    for (let i = 0; i < allWrapped.length; i += linesPerPage) {
      chunks.push(allWrapped.slice(i, i + linesPerPage));
    }
  }

  PRESCRIPTION_COPIES.forEach((viaLabel, viaIdx) => {
    chunks.forEach((chunk, chunkIdx) => {
      if (!(viaIdx === 0 && chunkIdx === 0)) {
        doc.addPage("a4", "portrait");
      }
      drawControleEspecialCopy(
        doc,
        0,
        0,
        210,
        297,
        viaLabel,
        logo,
        clinic,
        input,
        false,
        chunk,
        { pageIndex: chunkIdx, totalPages: chunks.length },
      );
    });
  });
}

/**
 * MODELO 3 — Atestado Médico
 */
function renderAtestadoMedico(
  doc: jsPDF,
  logo: string | null,
  clinic: ClinicIdentityConfig,
  input: ClinicalPdfInput,
) {
  const marginX = 18;
  const pageW = 210;
  const w = pageW - marginX * 2;
  const settings = input.pdfSettings ?? {};

  // Header: Logo left + Clinic name & subtitle beside it (no full divider line, matching photo 5)
  const headerBottom = drawStandardHeader(doc, logo, clinic, false, marginX, pageW);

  // Title: ATESTADO MÉDICO (left-aligned)
  let y = headerBottom + 10;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(13.5);
  doc.setTextColor(...BRAND_NAVY);
  doc.text("ATESTADO MÉDICO", marginX, y);

  y += 18;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...TEXT_DARK);

  // Line 1: Atesto para os devidos fins, que o(a) Sr.(a) [Nome do Paciente]
  const prefix1 = "Atesto para os devidos fins, que o(a) Sr.(a)";
  doc.text(prefix1, marginX, y);
  const p1W = doc.getTextWidth(prefix1) + 2.5;
  drawUnderlineField(doc, marginX + p1W, y, w - p1W, input.patientName, "left", 11);

  y += 10;
  drawUnderlineField(doc, marginX, y, w, "", "left", 11);

  // Line 2: Foi atendido(a) nesta clínica no dia [DD]/[MM]/[AAAA] às [HH:MM] horas
  y += 13;
  const attParts = parseDateParts(settings.attendance_date || input.issuedAt);
  const attTime = (settings.attendance_time ?? "").trim();

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...TEXT_DARK);
  const prefix2 = "Foi atendido(a) nesta clínica no dia";
  doc.text(prefix2, marginX, y);
  let cx = marginX + doc.getTextWidth(prefix2) + 2;

  drawUnderlineField(doc, cx, y, 11, attParts.day, "center", 11);
  cx += 11.5;
  doc.setFont("helvetica", "normal");
  doc.text("/", cx, y);
  cx += 2.5;
  drawUnderlineField(doc, cx, y, 11, attParts.month, "center", 11);
  cx += 11.5;
  doc.setFont("helvetica", "normal");
  doc.text("/", cx, y);
  cx += 2.5;
  drawUnderlineField(doc, cx, y, 16, attParts.year, "center", 11);
  cx += 18;

  doc.setFont("helvetica", "normal");
  doc.text("às", cx, y);
  cx += doc.getTextWidth("às") + 2;

  const horasW = doc.getTextWidth("horas.");
  const timeW = Math.max(pageW - marginX - cx - horasW - 2.5, 18);
  drawUnderlineField(doc, cx, y, timeW, attTime, "center", 11);
  doc.setFont("helvetica", "normal");
  doc.text("horas.", pageW - marginX, y, { align: "right" });

  // Line 3: Necessitando de [N] ([N por extenso]) dias de repouso.
  y += 13;
  const daysNum = typeof settings.rest_days === "number" && settings.rest_days >= 0 ? settings.rest_days : null;
  const daysStr = daysNum !== null ? String(daysNum) : "";
  const daysExt =
    (settings.rest_days_text ?? "").trim() ||
    (daysNum !== null ? numberToPortugueseWords(daysNum) : "");

  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...TEXT_DARK);
  const prefix3 = "Necessitando de";
  doc.text(prefix3, marginX, y);
  cx = marginX + doc.getTextWidth(prefix3) + 2.5;

  drawUnderlineField(doc, cx, y, 18, daysStr, "center", 11);
  cx += 20;
  doc.setFont("helvetica", "normal");
  doc.text("(", cx, y);
  cx += 3;
  const extW = Math.max(pageW - marginX - cx - 4, 48);
  drawUnderlineField(doc, cx, y, extW, daysExt, "center", 11);
  doc.setFont("helvetica", "normal");
  doc.text(")", pageW - marginX, y, { align: "right" });

  y += 10;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...TEXT_DARK);
  doc.text(daysNum === 1 ? "dia de repouso." : "dias de repouso.", marginX, y);

  // CID authorization & code
  y += 20;
  const authorizeCid = Boolean(settings.authorize_cid);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text("Autorizo colocar o CID:", marginX, y);
  cx = marginX + doc.getTextWidth("Autorizo colocar o CID:") + 5;

  // Sim [ ]
  doc.text("Sim", cx, y);
  cx += doc.getTextWidth("Sim") + 2;
  doc.setDrawColor(...TEXT_DARK);
  doc.setLineWidth(0.3);
  doc.rect(cx, y - 3.6, 4.2, 4.2, "S");
  if (authorizeCid) {
    doc.setFont("helvetica", "bold");
    doc.text("X", cx + 2.1, y - 0.3, { align: "center" });
    doc.setFont("helvetica", "normal");
  }
  cx += 12;

  // Não [ ]
  doc.text("Não", cx, y);
  cx += doc.getTextWidth("Não") + 2;
  doc.rect(cx, y - 3.6, 4.2, 4.2, "S");
  if (!authorizeCid) {
    doc.setFont("helvetica", "bold");
    doc.text("X", cx + 2.1, y - 0.3, { align: "center" });
    doc.setFont("helvetica", "normal");
  }

  y += 14;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5);
  doc.setTextColor(...TEXT_DARK);
  doc.text("CID.:", marginX, y);
  const cidLabelW = doc.getTextWidth("CID.:") + 2;
  drawUnderlineField(
    doc,
    marginX + cidLabelW,
    y,
    56,
    authorizeCid ? (settings.cid_code ?? "") : "",
    "left",
    10.5,
  );

  // Optional custom clinical observations (only when not purely auto-generated text)
  const extraObs = extractOptionalCertificateNotes(input.content);
  if (extraObs) {
    y += 14;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(...TEXT_DARK);
    const obsLines = doc.splitTextToSize(extraObs, w) as string[];
    doc.text(obsLines.slice(0, 6), marginX, y);
    y += Math.min(obsLines.length, 6) * 5.5;
  }

  // Local & date line: [Planaltina-GO], [dia] de [mês] de [ano]
  const issueParts = parseDateParts(input.issuedAt);
  const cityUf = (settings.city_uf ?? "").trim() || clinic.cityUf;
  const dateY = Math.max(y + 20, 206);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10.5);
  doc.setTextColor(...TEXT_DARK);
  const cityPrefix = `${cityUf},`;
  const localBlockX = marginX + 12;
  doc.text(cityPrefix, localBlockX, dateY);
  let lx = localBlockX + doc.getTextWidth(cityPrefix) + 2;
  drawUnderlineField(doc, lx, dateY, 14, issueParts.day, "center", 10.5);
  lx += 15.5;
  doc.setFont("helvetica", "normal");
  doc.text("de", lx, dateY);
  lx += doc.getTextWidth("de") + 2;
  drawUnderlineField(doc, lx, dateY, 44, issueParts.monthName, "center", 10.5);
  lx += 45.5;
  doc.setFont("helvetica", "normal");
  doc.text("de", lx, dateY);
  lx += doc.getTextWidth("de") + 2;
  drawUnderlineField(doc, lx, dateY, 22, issueParts.year, "center", 10.5);

  // Centered signature
  drawDoctorSignature(doc, pageW / 2, 240, 110, input, false);

  // Centered institutional footer (without top rule, matching photo 5)
  drawInstitutionalFooterBar(doc, clinic, false, marginX, pageW);
}

/**
 * MODELO 4 — Atestado de Comparecimento
 */
function renderAtestadoComparecimento(
  doc: jsPDF,
  logo: string | null,
  clinic: ClinicIdentityConfig,
  input: ClinicalPdfInput,
) {
  const marginX = 18;
  const pageW = 210;
  const w = pageW - marginX * 2;
  const settings = input.pdfSettings ?? {};

  // Header: Logo left + Clinic Name & Subtitle + thin horizontal line
  const headerBottom = drawStandardHeader(doc, logo, clinic, true, marginX, pageW);

  // Centered title: Atestado de Comparecimento
  let y = headerBottom + 16;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(15);
  doc.setTextColor(...BRAND_NAVY);
  doc.text("Atestado de Comparecimento", pageW / 2, y, { align: "center" });

  // Structured body
  y += 26;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...TEXT_DARK);

  const prefix1 = "Atesto para os devidos fins, que o(a) Sr.(a)";
  doc.text(prefix1, marginX, y);
  const p1W = doc.getTextWidth(prefix1) + 2.5;
  drawUnderlineField(doc, marginX + p1W, y, w - p1W, input.patientName, "left", 11);

  y += 10;
  drawUnderlineField(doc, marginX, y, w - 2, "", "left", 11);
  doc.setFont("helvetica", "normal");
  doc.text(".", pageW - marginX, y, { align: "right" });

  // Compareceu à consulta médica em [DD] / [MM] / [AAAA].
  y += 14;
  const attParts = parseDateParts(settings.attendance_date || input.issuedAt);
  const prefix2 = "Compareceu à consulta médica em";
  doc.text(prefix2, marginX, y);
  let cx = marginX + doc.getTextWidth(prefix2) + 2.5;
  drawUnderlineField(doc, cx, y, 16, attParts.day, "center", 11);
  cx += 17;
  doc.setFont("helvetica", "normal");
  doc.text("/", cx, y);
  cx += 3;
  drawUnderlineField(doc, cx, y, 16, attParts.month, "center", 11);
  cx += 17;
  doc.setFont("helvetica", "normal");
  doc.text("/", cx, y);
  cx += 3;
  drawUnderlineField(doc, cx, y, 22, attParts.year, "center", 11);
  doc.setFont("helvetica", "normal");
  doc.text(".", cx + 23.5, y);

  // No período [Matutino / Vespertino / HH:MM às HH:MM].
  y += 13;
  const prefix3 = "No período";
  doc.text(prefix3, marginX, y);
  const p3W = doc.getTextWidth(prefix3) + 2.5;
  const periodLineW = Math.min(w - p3W - 4, 110);
  drawUnderlineField(
    doc,
    marginX + p3W,
    y,
    periodLineW,
    settings.attendance_period ?? "",
    "left",
    11,
  );
  doc.setFont("helvetica", "normal");
  doc.text(".", marginX + p3W + periodLineW + 1.5, y);

  const extraObs = extractOptionalCertificateNotes(input.content);
  if (extraObs) {
    y += 15;
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(...TEXT_DARK);
    const obsLines = doc.splitTextToSize(extraObs, w) as string[];
    doc.text(obsLines.slice(0, 6), marginX, y);
    y += Math.min(obsLines.length, 6) * 5.5;
  }

  // Data: [DD] / [MM] / [AAAA]. (left-aligned, generous vertical space like photo 2)
  const issueParts = parseDateParts(input.issuedAt);
  const dataY = Math.max(y + 42, 200);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(11);
  doc.setTextColor(...TEXT_DARK);
  doc.text("Data:", marginX, dataY);
  let dx = marginX + doc.getTextWidth("Data:") + 2;
  drawUnderlineField(doc, dx, dataY, 14, issueParts.day, "center", 11);
  dx += 15;
  doc.setFont("helvetica", "normal");
  doc.text("/", dx, dataY);
  dx += 3;
  drawUnderlineField(doc, dx, dataY, 14, issueParts.month, "center", 11);
  dx += 15;
  doc.setFont("helvetica", "normal");
  doc.text("/", dx, dataY);
  dx += 3;
  drawUnderlineField(doc, dx, dataY, 20, issueParts.year, "center", 11);
  doc.setFont("helvetica", "normal");
  doc.text(".", dx + 21.5, dataY);

  // Right-aligned doctor signature (matching photo 2)
  drawDoctorSignature(doc, pageW - marginX - 48, 240, 96, input, false);

  // Footer with thin horizontal divider + address and phones
  drawInstitutionalFooterBar(doc, clinic, true, marginX, pageW);
}

/**
 * Extracts optional doctor notes appended after structured certificate paragraphs.
 */
function extractOptionalCertificateNotes(content?: string): string {
  const trimmed = String(content ?? "").trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("Atesto para os devidos fins")) {
    const parts = trimmed.split(/\n\n+/);
    return parts.slice(1).join("\n\n").trim();
  }
  return trimmed;
}

export interface ClinicalDocumentPdfOptions {
  mode?: "save" | "print";
}

export async function buildClinicalDocumentPdfDoc(input: ClinicalPdfInput): Promise<{
  doc: jsPDF;
  filename: string;
}> {
  const { jsPDF } = await import("jspdf");
  const clinic = resolveClinic(input.clinic);
  const template = resolveDocumentTemplate(input.type, input.pdfSettings);

  let isLandscapeSideBySide =
    template === "receituario_controle_especial" &&
    input.pdfSettings?.second_via_layout === "side_by_side";

  if (isLandscapeSideBySide) {
    // Only use compact side-by-side landscape when the entire prescription fits cleanly on 1 copy
    const probeDoc = new jsPDF({ unit: "mm", format: "a4", orientation: "landscape" });
    const compactW = 297 / 2 - 12;
    probeDoc.setFont("helvetica", "normal");
    probeDoc.setFontSize(8);
    const compactPrescLabelW = probeDoc.getTextWidth("Prescrição:") + 2;
    const compactLines = wrapControleEspecialLines(
      probeDoc,
      input.content || "",
      compactW,
      compactPrescLabelW,
      7.8,
    );
    if (compactLines.length > 12) {
      isLandscapeSideBySide = false;
    }
  }

  const doc = new jsPDF({
    unit: "mm",
    format: "a4",
    orientation: isLandscapeSideBySide ? "landscape" : "portrait",
  });

  const portalUrl = input.portalAccess?.portalUrl || getDefaultPortalLoginUrl();
  const [logo, qrDataUrl] = await Promise.all([
    loadLogoDataUrl(clinic.logoUrl),
    input.portalAccess ? generateQrDataUrl(portalUrl) : Promise.resolve(null),
  ]);

  switch (template) {
    case "receituario_controle_especial":
      renderReceituarioControleEspecial(doc, logo, clinic, input, isLandscapeSideBySide);
      break;
    case "atestado_medico":
      renderAtestadoMedico(doc, logo, clinic, input);
      break;
    case "atestado_comparecimento":
      renderAtestadoComparecimento(doc, logo, clinic, input);
      break;
    default:
      renderReceituarioSimples(doc, logo, clinic, input, qrDataUrl);
      break;
  }

  const safeSlug = (input.title || input.typeLabel || "documento-clinico")
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 44);

  return {
    doc,
    filename: `${safeSlug || "documento-clinico"}.pdf`,
  };
}

export async function clinicalDocumentPdf(
  input: ClinicalPdfInput,
  options: ClinicalDocumentPdfOptions = {},
) {
  const { doc, filename } = await buildClinicalDocumentPdfDoc(input);

  if (options.mode === "print" && typeof window !== "undefined") {
    doc.autoPrint();
    const blob = doc.output("blob");
    const blobUrl = URL.createObjectURL(blob);
    const printWin = window.open(blobUrl, "_blank", "noopener,noreferrer");
    if (!printWin) {
      doc.save(filename);
    }
    window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
    return;
  }

  doc.save(filename);
}
