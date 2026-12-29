import { describe, expect, it } from "vitest";
import {
  formatDoctorShortName,
  formatDoctorTooltip,
  formatPatientShortName,
} from "@/lib/format-name";

describe("formatDoctorShortName", () => {
  it("preserves honorific prefix and first name", () => {
    expect(formatDoctorShortName("Dr. Anderson Calazans")).toBe("Dr. Anderson");
    expect(formatDoctorShortName("Dra. Fernanda Costa Silva")).toBe("Dra. Fernanda");
    expect(formatDoctorShortName("dr rafael calazans")).toBe("Dr. rafael");
  });

  it("returns first name when there is no honorific", () => {
    expect(formatDoctorShortName("Carlos Eduardo Mendes")).toBe("Carlos");
  });

  it("handles empty or missing names", () => {
    expect(formatDoctorShortName(null)).toBe("—");
    expect(formatDoctorShortName("   ")).toBe("—");
  });
});

describe("formatDoctorTooltip", () => {
  it("combines full name, specialty and CRM cleanly", () => {
    expect(formatDoctorTooltip("Dr. Anderson Calazans", "Ultrassonografia", "CRM-DF 12345")).toBe(
      "Dr. Anderson Calazans · Ultrassonografia · CRM-DF 12345",
    );
    expect(formatDoctorTooltip("Dra. Helena", "Clínica Médica", null)).toBe(
      "Dra. Helena · Clínica Médica",
    );
  });
});

describe("formatPatientShortName", () => {
  it("keeps short names unchanged", () => {
    expect(formatPatientShortName("Ana Paula Silva")).toBe("Ana Paula Silva");
  });

  it("abbreviates middle names to initials and skips Portuguese connectors", () => {
    expect(formatPatientShortName("Manuela Calazans Carritilha")).toBe("Manuela C. Carritilha");
    expect(formatPatientShortName("Maria Aparecida dos Santos")).toBe("Maria A. Santos");
  });

  it("falls back to first and last name when abbreviated form is still very long", () => {
    expect(formatPatientShortName("Francisco Sebastião Rodrigues Albuquerque")).toBe(
      "Francisco Albuquerque",
    );
  });

  it("handles empty input safely", () => {
    expect(formatPatientShortName("")).toBe("—");
    expect(formatPatientShortName(undefined)).toBe("—");
  });
});
