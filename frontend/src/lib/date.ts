const BRAZIL_TZ = "America/Sao_Paulo";

/**
 * Formats an ISO date (`YYYY-MM-DD`), ISO datetime, or Date instance to Brazilian `DD/MM/AAAA`.
 * Pure ISO dates (`YYYY-MM-DD`) are formatted directly without UTC-to-local day shifts.
 */
export function formatDateBr(value: unknown, fallback = "—"): string {
  if (value === null || value === undefined || value === "") return fallback;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return fallback;
    return value.toLocaleDateString("pt-BR", {
      timeZone: BRAZIL_TZ,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  }

  const raw = String(value).trim();
  if (!raw) return fallback;

  // Already DD/MM/YYYY
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(raw)) {
    return raw;
  }

  // Exact YYYY-MM-DD (avoid timezone shifts on pure date fields like birth_date / exam_date)
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(raw);
  if (dateOnly) {
    return `${dateOnly[3]}/${dateOnly[2]}/${dateOnly[1]}`;
  }

  // SQL datetime without timezone offset (`YYYY-MM-DD HH:mm:ss` or `YYYY-MM-DDTHH:mm`)
  const localDateTime = /^(\d{4})-(\d{2})-(\d{2})[ T]\d{2}:\d{2}(?::\d{2})?$/.exec(raw);
  if (localDateTime) {
    return `${localDateTime[3]}/${localDateTime[2]}/${localDateTime[1]}`;
  }

  // Full ISO timestamp with timezone (e.g. `2026-12-29T16:20:00.000000Z`)
  const parsed = new Date(raw);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleDateString("pt-BR", {
      timeZone: BRAZIL_TZ,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    });
  }

  return raw;
}

/**
 * Formats an ISO datetime or Date instance to Brazilian `DD/MM/AAAA HH:mm` (America/Sao_Paulo).
 */
export function formatDateTimeBr(value: unknown, fallback = "—"): string {
  if (value === null || value === undefined || value === "") return fallback;

  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return fallback;
    return value.toLocaleString("pt-BR", {
      timeZone: BRAZIL_TZ,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  const raw = String(value).trim();
  if (!raw) return fallback;

  // Date-only string
  if (/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    return formatDateBr(raw, fallback);
  }

  const normalized = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(raw) ? raw.replace(" ", "T") : raw;
  const parsed = new Date(normalized);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toLocaleString("pt-BR", {
      timeZone: BRAZIL_TZ,
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  }

  return raw;
}

/**
 * Formats a `YYYY-MM` month key to Brazilian `MM/AAAA`.
 */
export function formatMonthBr(value: unknown, fallback = "—"): string {
  if (value === null || value === undefined || value === "") return fallback;
  const raw = String(value).trim();
  const match = /^(\d{4})-(\d{2})$/.exec(raw);
  if (match) {
    return `${match[2]}/${match[1]}`;
  }
  return raw || fallback;
}

/**
 * Converts an ISO date string (`YYYY-MM-DD`) to Brazilian display (`DD/MM/AAAA`), or `""`.
 */
export function isoToBrDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const trimmed = iso.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(trimmed);
  if (match) {
    return `${match[3]}/${match[2]}/${match[1]}`;
  }
  if (/^\d{2}\/\d{2}\/\d{4}$/.test(trimmed)) {
    return trimmed;
  }
  return "";
}

/**
 * Converts a local Date instance to ISO `YYYY-MM-DD`.
 */
export function dateToIso(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Converts an ISO `YYYY-MM-DD` string into a local midday Date (immune to DST/UTC shift).
 */
export function isoToLocalDate(iso: string | null | undefined): Date | undefined {
  if (!iso) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso.trim());
  if (!match) return undefined;
  const y = Number(match[1]);
  const m = Number(match[2]);
  const d = Number(match[3]);
  const candidate = new Date(y, m - 1, d, 12, 0, 0);
  if (
    candidate.getFullYear() !== y ||
    candidate.getMonth() !== m - 1 ||
    candidate.getDate() !== d
  ) {
    return undefined;
  }
  return candidate;
}

/**
 * Validates a Brazilian date string (`DD/MM/AAAA`) and returns ISO `YYYY-MM-DD` or `""`.
 */
export function parseBrDateToIso(br: string): string {
  const trimmed = br.trim();
  if (!trimmed) return "";

  // Also accept pasted ISO YYYY-MM-DD
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    const valid = isoToLocalDate(trimmed);
    return valid ? trimmed : "";
  }

  const brMatch = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(trimmed);
  if (!brMatch) return "";

  const d = Number(brMatch[1]);
  const m = Number(brMatch[2]);
  const y = Number(brMatch[3]);
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return "";

  const check = new Date(y, m - 1, d, 12, 0, 0);
  if (check.getFullYear() !== y || check.getMonth() !== m - 1 || check.getDate() !== d) {
    return "";
  }

  return `${String(y).padStart(4, "0")}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/**
 * Applies `DD/MM/AAAA` typing mask. If user pastes `YYYY-MM-DD`, auto-converts to `DD/MM/AAAA`.
 */
export function maskBrDate(raw: string): string {
  const trimmed = raw.trim();
  const isoMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[3]}/${isoMatch[2]}/${isoMatch[1]}`;
  }

  const digits = raw.replace(/\D/g, "").slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

/**
 * Applies `HH:mm` 24-hour typing mask.
 */
export function maskTime24(raw: string): string {
  const digits = raw.replace(/\D/g, "").slice(0, 4);
  if (digits.length <= 2) return digits;
  return `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

/**
 * Validates `HH:mm` in 24-hour format (`00:00` – `23:59`).
 */
export function isValidTime24(value: string): boolean {
  const m = /^(\d{2}):(\d{2})$/.exec(value.trim());
  if (!m) return false;
  const hh = Number(m[1]);
  const mm = Number(m[2]);
  return hh >= 0 && hh <= 23 && mm >= 0 && mm <= 59;
}

/**
 * Replaces embedded `YYYY-MM-DD` dates inside text labels (e.g. `Prontuário · 2026-12-29` -> `Prontuário · 29/12/2026`).
 */
export function formatEmbeddedIsoDates(text: string): string {
  return text.replace(/\b(\d{4})-(\d{2})-(\d{2})\b/g, "$3/$2/$1");
}
