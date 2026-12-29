export type ClinicalDocumentType =
  | "receituario"
  | "receituario_controle_especial"
  | "atestado"
  | "atestado_comparecimento"
  | "laudo"
  | "encaminhamento"
  | "solicitacao_exame";

export type ClinicalDocumentTemplate =
  | "receituario_simples"
  | "receituario_controle_especial"
  | "atestado_medico"
  | "atestado_comparecimento";

export type SecondViaLayout = "separate_pages" | "side_by_side";

export interface ClinicIdentityConfig {
  name: string;
  subtitle: string;
  phone: string;
  phones: string;
  address: string;
  cityUf: string;
  logoUrl: string;
}

/**
 * Central institutional identity used in live letterhead previews and jsPDF exports.
 */
export const CLINIC_IDENTITY: ClinicIdentityConfig = {
  name: "Calazans Medicina e Diagnóstico",
  subtitle: "Ultrassonografia · Exames Laboratoriais · Consultas Especializadas",
  phone: "(61) 3637-3733",
  phones: "(61) 3637-3733 / 9.8440-7548",
  address: "QD 09 LOTE 10 LOJA 02/03 – Santa Rita – Planaltina-GO",
  cityUf: "Planaltina-GO",
  logoUrl: "/calazans-logo.png",
};

export interface ClinicalBuyerInfo {
  name?: string;
  rg?: string;
  address?: string;
  city?: string;
  uf?: string;
  phone?: string;
}

export interface ClinicalMedicationEntry {
  name: string;
  dosage: string;
  period: string;
}

export interface ClinicalDocumentPdfSettings {
  template?: ClinicalDocumentTemplate;
  paper?: string;
  show_header?: boolean;
  show_signature?: boolean;
  patient_address?: string;
  attendance_date?: string;
  attendance_time?: string;
  rest_days?: number | null;
  rest_days_text?: string;
  authorize_cid?: boolean;
  cid_code?: string;
  attendance_period?: string;
  city_uf?: string;
  include_second_via?: boolean;
  second_via_layout?: SecondViaLayout;
  copies?: string[];
  buyer_info?: ClinicalBuyerInfo;
  medications?: ClinicalMedicationEntry[];
}

export const PRESCRIPTION_COPIES = ["1ª VIA - FARMÁCIA", "2ª VIA - PACIENTE"] as const;

export const DOC_TYPE_LABELS: Record<ClinicalDocumentType, string> = {
  receituario: "Receituário Simples",
  receituario_controle_especial: "Receituário de Controle Especial",
  atestado: "Atestado Médico",
  atestado_comparecimento: "Atestado de Comparecimento",
  laudo: "Laudo Clínico",
  encaminhamento: "Encaminhamento",
  solicitacao_exame: "Solicitação de Exame",
};

export function resolveDocumentTemplate(
  type: ClinicalDocumentType | string | undefined,
  pdfSettings?: ClinicalDocumentPdfSettings | null,
): ClinicalDocumentTemplate {
  if (pdfSettings?.template) return pdfSettings.template;
  switch (type) {
    case "receituario_controle_especial":
      return "receituario_controle_especial";
    case "atestado":
      return "atestado_medico";
    case "atestado_comparecimento":
      return "atestado_comparecimento";
    default:
      return "receituario_simples";
  }
}

export function isPrescriptionType(type: ClinicalDocumentType | string | "" | undefined | null): boolean {
  return type === "receituario" || type === "receituario_controle_especial";
}

export function resolvePrescriptionCopies(
  type: ClinicalDocumentType | string | "" | undefined | null,
): readonly string[] {
  return isPrescriptionType(type) ? PRESCRIPTION_COPIES : [];
}

export function formatDoctorCrm(crm?: string | null, defaultUf = "GO"): string {
  const raw = String(crm ?? "").trim();
  if (!raw) return "";

  const cleaned = raw.replace(/\s+/g, " ");

  // "CRM-GO 12345", "CRM/GO 12345", "CRM: GO 12345", "CRM - GO 12345", "CRM GO 12345"
  const prefixUfFirst = /^crm\s*[-:/\s]*([a-z]{2})\s*[-:/\s]*(\d[\d.]*)$/i.exec(cleaned);
  if (prefixUfFirst) {
    return `CRM-${prefixUfFirst[1]!.toUpperCase()} ${prefixUfFirst[2]}`;
  }

  // "CRM 12345-GO", "CRM-12345/GO", "CRM: 12345 GO"
  const prefixNumFirst = /^crm\s*[-:/\s]*(\d[\d.]*)\s*[-:/\s]+([a-z]{2})$/i.exec(cleaned);
  if (prefixNumFirst) {
    return `CRM-${prefixNumFirst[2]!.toUpperCase()} ${prefixNumFirst[1]}`;
  }

  // "12345-GO", "12345/GO", "12345 GO"
  const numThenUf = /^(\d[\d.]*)\s*[-:/\s]+([a-z]{2})$/i.exec(cleaned);
  if (numThenUf) {
    return `CRM-${numThenUf[2]!.toUpperCase()} ${numThenUf[1]}`;
  }

  // "GO 12345", "GO-12345", "GO/12345"
  const ufThenNum = /^([a-z]{2})\s*[-:/\s]*(\d[\d.]*)$/i.exec(cleaned);
  if (ufThenNum) {
    return `CRM-${ufThenNum[1]!.toUpperCase()} ${ufThenNum[2]}`;
  }

  // "12345" or "CRM 12345" or "CRM-12345" (number without UF -> default UF)
  const numOnly = /^(?:crm\s*[-:/\s]*)?(\d[\d.]*)$/i.exec(cleaned);
  if (numOnly) {
    return `CRM-${defaultUf.toUpperCase()} ${numOnly[1]}`;
  }

  return cleaned;
}

export function getTodayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function getCurrentTimeHHMM(): string {
  const now = new Date();
  return `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
}

export function parseDateParts(dateStr?: string | null): {
  day: string;
  month: string;
  monthName: string;
  year: string;
  formatted: string;
} {
  const months = [
    "janeiro",
    "fevereiro",
    "março",
    "abril",
    "maio",
    "junho",
    "julho",
    "agosto",
    "setembro",
    "outubro",
    "novembro",
    "dezembro",
  ];

  let dateObj: Date | null = null;
  const trimmed = String(dateStr ?? "").trim();

  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const [y, m, d] = trimmed.split("-").map(Number);
    if (y && m && d) {
      dateObj = new Date(y, m - 1, d, 12, 0, 0);
    }
  } else if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
    const [d, m, y] = trimmed.split("/").map(Number);
    if (y && m && d) {
      dateObj = new Date(y, m - 1, d, 12, 0, 0);
    }
  } else if (trimmed) {
    const parsed = new Date(trimmed);
    if (!Number.isNaN(parsed.getTime())) {
      dateObj = parsed;
    }
  }

  if (!dateObj) {
    dateObj = new Date();
  }

  const day = String(dateObj.getDate()).padStart(2, "0");
  const month = String(dateObj.getMonth() + 1).padStart(2, "0");
  const year = String(dateObj.getFullYear());
  const monthName = months[dateObj.getMonth()] ?? "";

  return {
    day,
    month,
    monthName,
    year,
    formatted: `${day}/${month}/${year}`,
  };
}

const UNITS_PT = [
  "zero",
  "um",
  "dois",
  "três",
  "quatro",
  "cinco",
  "seis",
  "sete",
  "oito",
  "nove",
];

const TEENS_PT = [
  "dez",
  "onze",
  "doze",
  "treze",
  "quatorze",
  "quinze",
  "dezesseis",
  "dezessete",
  "dezoito",
  "dezenove",
];

const TENS_PT = [
  "",
  "dez",
  "vinte",
  "trinta",
  "quarenta",
  "cinquenta",
  "sessenta",
  "setenta",
  "oitenta",
  "noventa",
];

const HUNDREDS_PT = [
  "",
  "cento",
  "duzentos",
  "trezentos",
  "quatrocentos",
  "quinhentos",
  "seiscentos",
  "setecentos",
  "oitocentos",
  "novecentos",
];

export function numberToPortugueseWords(value: number): string {
  if (!Number.isFinite(value) || value < 0 || !Number.isInteger(value)) return "";
  if (value === 0) return "zero";
  if (value === 100) return "cem";
  if (value > 999) return String(value);

  const parts: string[] = [];
  const hundreds = Math.floor(value / 100);
  const remainder = value % 100;

  if (hundreds > 0) {
    parts.push(HUNDREDS_PT[hundreds] ?? "");
  }

  if (remainder > 0) {
    if (remainder < 10) {
      parts.push(UNITS_PT[remainder] ?? "");
    } else if (remainder < 20) {
      parts.push(TEENS_PT[remainder - 10] ?? "");
    } else {
      const tens = Math.floor(remainder / 10);
      const unit = remainder % 10;
      if (unit === 0) {
        parts.push(TENS_PT[tens] ?? "");
      } else {
        parts.push(`${TENS_PT[tens] ?? ""} e ${UNITS_PT[unit] ?? ""}`);
      }
    }
  }

  return parts.filter(Boolean).join(" e ");
}

export function composeStructuredCertificateText(
  type: "atestado" | "atestado_comparecimento",
  patientName: string,
  settings: ClinicalDocumentPdfSettings,
  extraNotes?: string,
): string {
  const safePatient = patientName.trim() || "Paciente";
  const notes = (extraNotes ?? "").trim();

  if (type === "atestado") {
    const attDate = parseDateParts(settings.attendance_date).formatted;
    const attTime = (settings.attendance_time ?? "").trim() || "__:__";
    const days = settings.rest_days;
    const daysText =
      (settings.rest_days_text ?? "").trim() ||
      (typeof days === "number" ? numberToPortugueseWords(days) : "");
    const daysFragment =
      typeof days === "number" && days > 0
        ? `${days}${daysText ? ` (${daysText})` : ""} ${days === 1 ? "dia" : "dias"}`
        : "____ (________) dias";
    const cidLine = settings.authorize_cid
      ? `Autorizo colocar o CID: Sim [X]  Não [ ]${settings.cid_code?.trim() ? `\nCID.: ${settings.cid_code.trim()}` : "\nCID.: ________"}`
      : "Autorizo colocar o CID: Sim [ ]  Não [X]";

    const base = [
      `Atesto para os devidos fins, que o(a) Sr.(a) ${safePatient}`,
      `Foi atendido(a) nesta clínica no dia ${attDate} às ${attTime} horas.`,
      `Necessitando de ${daysFragment} de repouso.`,
      cidLine,
    ].join("\n");

    return notes ? `${base}\n\n${notes}` : base;
  }

  const attDate = parseDateParts(settings.attendance_date).formatted;
  const period = (settings.attendance_period ?? "").trim() || "________________";
  const base = [
    `Atesto para os devidos fins, que o(a) Sr.(a) ${safePatient}`,
    `Compareceu à consulta médica em ${attDate}.`,
    `No período ${period}.`,
  ].join("\n");

  return notes ? `${base}\n\n${notes}` : base;
}
