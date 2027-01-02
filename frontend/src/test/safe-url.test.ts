import { describe, expect, it } from "vitest";
import {
  MAX_EXAM_UPLOAD_BYTES,
  sanitizeAssetUrl,
  sanitizeExternalUrl,
  validateClientExamFile,
} from "@/lib/safe-url";

describe("safe-url XSS & upload pre-validation guards", () => {
  it("allows only https/http external URLs and blocks javascript/data/vbscript schemes", () => {
    expect(
      sanitizeExternalUrl("https://project.supabase.co/storage/v1/object/sign/exam-results/id.pdf?token=abc"),
    ).toBe("https://project.supabase.co/storage/v1/object/sign/exam-results/id.pdf?token=abc");
    expect(sanitizeExternalUrl("http://localhost:8000/storage/file.pdf")).toBe(
      "http://localhost:8000/storage/file.pdf",
    );

    expect(sanitizeExternalUrl("javascript:alert(1)")).toBeNull();
    expect(sanitizeExternalUrl("  JaVaScRiPt:alert(document.cookie) ")).toBeNull();
    expect(sanitizeExternalUrl("data:text/html,<script>alert(1)</script>")).toBeNull();
    expect(sanitizeExternalUrl("vbscript:msgbox(1)")).toBeNull();
    expect(sanitizeExternalUrl("file:///etc/passwd")).toBeNull();
    expect(sanitizeExternalUrl("https://example.com/\u0000evil")).toBeNull();
  });

  it("sanitizes asset URLs for img src without allowing protocol-relative or script URIs", () => {
    expect(sanitizeAssetUrl("/calazans-logo.png")).toBe("/calazans-logo.png");
    expect(sanitizeAssetUrl("https://cdn.calazans.med.br/logo.png")).toBe(
      "https://cdn.calazans.med.br/logo.png",
    );
    expect(sanitizeAssetUrl("//evil.example/tracker.png")).toBe("/calazans-logo.png");
    expect(sanitizeAssetUrl("javascript:alert(1)")).toBe("/calazans-logo.png");
    expect(sanitizeAssetUrl("data:text/html,<svg onload=alert(1)>")).toBe("/calazans-logo.png");
  });

  it("blocks dangerous extensions, double extensions, and files over 10 MB", () => {
    const validPdf = new File(["%PDF-1.4\n..."], "laudo.pdf", { type: "application/pdf" });
    expect(validateClientExamFile(validPdf)).toBeNull();

    const svgFile = new File(["<svg/>"], "xss.svg", { type: "image/svg+xml" });
    expect(validateClientExamFile(svgFile)).not.toBeNull();

    const doubleExt = new File(["<?php echo 1;"], "laudo.php.pdf", { type: "application/pdf" });
    expect(validateClientExamFile(doubleExt)).not.toBeNull();

    const htmlDisguised = new File(["<html>"], "laudo.html.png", { type: "image/png" });
    expect(validateClientExamFile(htmlDisguised)).not.toBeNull();

    const oversized = new File([new Uint8Array(MAX_EXAM_UPLOAD_BYTES + 1)], "grande.pdf", {
      type: "application/pdf",
    });
    expect(validateClientExamFile(oversized)).toContain("10 MB");
  });
});
