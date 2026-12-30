const HONORIFIC_MAP: Record<string, string> = {
  dr: "Dr.",
  "dr.": "Dr.",
  dra: "Dra.",
  "dra.": "Dra.",
  prof: "Prof.",
  "prof.": "Prof.",
  profa: "Profa.",
  "profa.": "Profa.",
};

const NAME_CONNECTORS = new Set(["da", "de", "do", "das", "dos", "e"]);

function normalizeSpaces(value: string | null | undefined): string {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

/**
 * Formats a doctor's name compactly for table cells:
 * keeps honorific title (if present, e.g. "Dr." / "Dra.") + first given name.
 *
 * Examples:
 * - "Dr. Anderson Calazans" -> "Dr. Anderson"
 * - "Dra. Fernanda Costa Silva" -> "Dra. Fernanda"
 * - "Carlos Eduardo Mendes" -> "Carlos"
 */
export function formatDoctorShortName(fullName: string | null | undefined): string {
  const clean = normalizeSpaces(fullName);
  if (!clean) return "—";

  const parts = clean.split(" ");
  const firstLower = parts[0]!.toLowerCase();
  const honorific = HONORIFIC_MAP[firstLower];

  if (honorific) {
    const givenName = parts[1];
    return givenName ? `${honorific} ${givenName}` : honorific;
  }

  return parts[0]!;
}

/**
 * Builds the full tooltip string for a doctor cell (Full Name · Specialty · CRM).
 */
export function formatDoctorTooltip(
  fullName: string | null | undefined,
  specialty?: string | null,
  crm?: string | null,
): string {
  const segments = [
    normalizeSpaces(fullName),
    normalizeSpaces(specialty),
    normalizeSpaces(crm),
  ].filter(Boolean);

  return segments.join(" · ");
}

/**
 * Abbreviates long patient names cleanly while keeping readability:
 * - Names up to `maxLength` (default 20 chars) are returned intact.
 * - Longer 3+ word names become "First M. Last" (skipping Portuguese connectors da/de/do/dos/das/e).
 * - If even "First M. Last" exceeds `maxLength + 4`, falls back to "First Last".
 *
 * Examples:
 * - "Ana Silva" -> "Ana Silva"
 * - "Manuela Calazans Carritilha" -> "Manuela C. Carritilha"
 * - "Maria Aparecida dos Santos" -> "Maria A. Santos"
 * - "Francisco Sebastião Rodrigues Albuquerque" -> "Francisco Albuquerque"
 */
export function formatPatientShortName(
  fullName: string | null | undefined,
  maxLength = 20,
): string {
  const clean = normalizeSpaces(fullName);
  if (!clean) return "—";
  if (clean.length <= maxLength) return clean;

  const parts = clean.split(" ");
  if (parts.length <= 2) return clean;

  const first = parts[0]!;
  const last = parts[parts.length - 1]!;
  const middleTokens = parts
    .slice(1, -1)
    .filter((token) => !NAME_CONNECTORS.has(token.toLowerCase()));

  if (middleTokens.length > 0) {
    const initials = middleTokens.map((token) => `${token[0]!.toUpperCase()}.`).join(" ");
    const withInitials = `${first} ${initials} ${last}`;
    if (withInitials.length <= maxLength + 4) {
      return withInitials;
    }
  }

  return `${first} ${last}`;
}

/**
 * Replaces the word "Ultrassonografia" (case-insensitive) with "USG"
 * for compact table display in the frontend without mutating stored data.
 */
export function abbreviateUltrassonografia(value: string | null | undefined): string {
  const clean = normalizeSpaces(value);
  if (!clean) return "";
  return clean.replace(/\bultrassonografia\b/gi, "USG");
}
