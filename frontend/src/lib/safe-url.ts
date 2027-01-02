const ALLOWED_EXTERNAL_PROTOCOLS = new Set(["https:", "http:"]);

const DANGEROUS_FILE_EXTENSIONS = new Set([
  "php",
  "phtml",
  "phar",
  "svg",
  "svgz",
  "html",
  "htm",
  "xhtml",
  "js",
  "mjs",
  "cjs",
  "exe",
  "dll",
  "bat",
  "cmd",
  "sh",
  "ps1",
  "zip",
  "rar",
  "7z",
  "tar",
  "gz",
  "xml",
  "jsp",
  "asp",
  "aspx",
]);

const ALLOWED_EXAM_MIME_TYPES = new Set([
  "application/pdf",
  "image/jpeg",
  "image/png",
]);

const ALLOWED_EXAM_EXTENSIONS = new Set(["pdf", "jpg", "jpeg", "png"]);

export const MAX_EXAM_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB

function hasControlCharacters(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) {
      return true;
    }
  }
  return false;
}

/**
 * Validates an external URL (e.g. signed S3 report URL) allowing strictly `https://` or `http://`,
 * blocking `javascript:`, `data:text/html`, `vbscript:`, control characters, and malformed URLs.
 */
export function sanitizeExternalUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== "string") return null;
  const trimmed = rawUrl.trim();
  if (!trimmed || hasControlCharacters(trimmed)) return null;
  if (!/^https?:\/\//i.test(trimmed)) return null;

  try {
    const parsed = new URL(trimmed);
    if (!ALLOWED_EXTERNAL_PROTOCOLS.has(parsed.protocol)) {
      return null;
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

/**
 * Validates a static asset URL for `<img src>` (allows root-relative `/path` or `https://`/`http://`,
 * rejecting protocol-relative `//`, `javascript:`, and `data:text/html`).
 */
export function sanitizeAssetUrl(
  rawUrl: string | null | undefined,
  fallback = "/calazans-logo.png",
): string {
  if (!rawUrl || typeof rawUrl !== "string") return fallback;
  const trimmed = rawUrl.trim();
  if (!trimmed || hasControlCharacters(trimmed)) return fallback;
  if (trimmed.startsWith("//")) return fallback;

  if (trimmed.startsWith("/")) {
    return trimmed;
  }

  return sanitizeExternalUrl(trimmed) ?? fallback;
}

/**
 * Opens an API-provided external URL only after strict HTTP(S) protocol validation.
 */
export function openSafeExternalUrl(rawUrl: string, download = false): void {
  const safeUrl = sanitizeExternalUrl(rawUrl);
  if (!safeUrl) {
    throw new Error("URL bloqueada por política de segurança.");
  }

  if (download) {
    window.location.assign(safeUrl);
    return;
  }

  const opened = window.open(safeUrl, "_blank", "noopener,noreferrer");
  if (!opened) {
    window.location.assign(safeUrl);
  }
}

/**
 * Client-side pre-validation for exam report uploads (enforced authoritatively again on the backend
 * via MIME + magic-byte inspection).
 */
export function validateClientExamFile(file: File): string | null {
  if (!file || file.size <= 0) {
    return "O arquivo selecionado está vazio.";
  }

  if (file.size > MAX_EXAM_UPLOAD_BYTES) {
    return "O arquivo excede o limite de 10 MB.";
  }

  const name = file.name.trim();
  if (!name || name.includes("..") || name.includes("/") || name.includes("\\")) {
    return "Nome de arquivo inválido.";
  }

  const parts = name.toLowerCase().split(".");
  if (parts.length < 2) {
    return "Formato inválido. Selecione um arquivo PDF, JPG ou PNG.";
  }

  const finalExt = parts[parts.length - 1] ?? "";
  if (!ALLOWED_EXAM_EXTENSIONS.has(finalExt)) {
    return "Formato inválido. Selecione um arquivo PDF, JPG ou PNG.";
  }

  for (const segment of parts.slice(1)) {
    if (DANGEROUS_FILE_EXTENSIONS.has(segment)) {
      return "Arquivo bloqueado por conter extensão não permitida.";
    }
  }

  if (file.type && !ALLOWED_EXAM_MIME_TYPES.has(file.type)) {
    return "Formato inválido. Selecione um arquivo PDF, JPG ou PNG.";
  }

  return null;
}
