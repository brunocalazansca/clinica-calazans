import { describe, it, expect } from "vitest";
import { overtime, coverageAllowed, totals } from "@/lib/clinic";
describe("Regras da clínica", () => {
  it("soma somente excessos positivos das duas saídas", () => {
    expect(overtime("12:15", "18:30")).toBe(45);
  });
  it("não subtrai saídas antecipadas do excesso final", () => {
    expect(overtime("11:45", "18:30")).toBe(30);
  });
  it("sem as duas saídas não usa entrada ou retorno para criar saldo", () => {
    expect(overtime(null, null)).toBe(0);
  });
  it("usa horários padrão individuais", () => {
    expect(overtime("13:20", "19:15", "13:00", "19:00")).toBe(35);
  });
  it("bloqueia cobertura zero em dia de ultrassom", () => {
    expect(coverageAllowed(true, 2, 2)).toBe(false);
    expect(coverageAllowed(true, 2, 1)).toBe(true);
  });
  it("permite folga sem ultrassom", () => {
    expect(coverageAllowed(false, 1, 1)).toBe(true);
  });
  it("separa dinheiro e cartão no caixa", () => {
    expect(
      totals([
        { id: "1", payment_method: "Dinheiro", amount: 65 },
        { id: "2", payment_method: "Cartão", amount: 200 },
      ]),
    ).toEqual({ cash: 65, card: 200, all: 265 });
  });
});

import { canWrite, allowed, scheduleMatches, leaveCoverage } from "@/lib/clinic";
import { canAccessModule, getDefaultRouteTarget, getRoleLabel, hasCapability } from "@/lib/permissions";
import { demoData } from "@/lib/clinic-demo";
describe("Permissões das telas e escala", () => {
  it("paciente só pode solicitar agenda e acessar seu portal", () => {
    expect(canWrite("agenda", "paciente")).toBe(true);
    expect(canWrite("resultados", "paciente")).toBe(false);
    expect(allowed("financeiro", "paciente")).toBe(false);
    expect(canAccessModule("queue", "paciente")).toBe(false);
    expect(canAccessModule("visits", "paciente")).toBe(false);
    expect(canAccessModule("medications", "paciente")).toBe(false);
    expect(getDefaultRouteTarget("paciente")).toEqual({
      to: "/$module",
      params: { module: "portal" },
    });
  });
  it("médico acessa módulos clínicos e fica bloqueado em financeiro, dashboard, equipe e portal", () => {
    expect(allowed("agenda", "medico")).toBe(true);
    expect(allowed("pacientes", "medico")).toBe(true);
    expect(allowed("visits", "medico")).toBe(true);
    expect(allowed("clinical-documents", "medico")).toBe(true);
    expect(allowed("reviews", "medico")).toBe(true);
    expect(allowed("medications", "medico")).toBe(true);
    expect(canWrite("agenda", "medico")).toBe(false);
    expect(hasCapability("medico", "canCreateClinicalDocument")).toBe(true);
    expect(hasCapability("medico", "canEditClinicalVisits")).toBe(true);
    expect(allowed("dashboard", "medico")).toBe(false);
    expect(allowed("financeiro", "medico")).toBe(false);
    expect(allowed("funcionarios", "medico")).toBe(false);
    expect(allowed("portal", "medico")).toBe(false);
    expect(getDefaultRouteTarget("medico")).toEqual({
      to: "/$module",
      params: { module: "agenda" },
    });
  });
  it("recepção e admin acessam histórico/prontuários apenas em leitura e impressão, sem editar", () => {
    expect(allowed("dashboard", "recepcao")).toBe(true);
    expect(allowed("queue", "recepcao")).toBe(true);
    expect(allowed("medications", "recepcao")).toBe(true);
    expect(allowed("medications", "admin")).toBe(true);
    expect(allowed("clinical-documents", "recepcao")).toBe(true);
    expect(allowed("visits", "recepcao")).toBe(true);
    expect(canWrite("visits", "recepcao")).toBe(false);
    expect(hasCapability("recepcao", "canEditClinicalVisits")).toBe(false);
    expect(allowed("visits", "admin")).toBe(true);
    expect(canWrite("visits", "admin")).toBe(false);
    expect(hasCapability("admin", "canEditClinicalVisits")).toBe(false);
    expect(allowed("clinical-documents", "admin")).toBe(true);
    expect(canWrite("clinical-documents", "admin")).toBe(false);
    expect(hasCapability("admin", "canCreateClinicalDocument")).toBe(false);
    expect(allowed("procedimentos", "recepcao")).toBe(true);
    expect(allowed("horas", "recepcao")).toBe(true);
    expect(canWrite("ponto", "recepcao")).toBe(false);
    expect(canWrite("procedimentos", "recepcao")).toBe(false);
    expect(hasCapability("recepcao", "canCreateClinicalDocument")).toBe(false);
    expect(hasCapability("recepcao", "canOpenVisitFromQueue")).toBe(false);
    expect(hasCapability("recepcao", "canCallLaboratorialFromQueue")).toBe(true);
    expect(hasCapability("admin", "canCallLaboratorialFromQueue")).toBe(false);
    expect(hasCapability("medico", "canCallLaboratorialFromQueue")).toBe(false);
    expect(hasCapability("paciente", "canCallLaboratorialFromQueue")).toBe(false);
    expect(getRoleLabel("recepcao")).toBe("Técnico(a) de Laboratório");
    expect(hasCapability("recepcao", "canRemoveFromQueue")).toBe(true);
    expect(hasCapability("admin", "canRemoveFromQueue")).toBe(true);
    expect(hasCapability("medico", "canRemoveFromQueue")).toBe(false);
    expect(hasCapability("paciente", "canRemoveFromQueue")).toBe(false);
    expect(allowed("reviews", "recepcao")).toBe(false);
    expect(allowed("funcionarios", "recepcao")).toBe(false);
    expect(allowed("usuarios", "recepcao")).toBe(false);
    expect(getDefaultRouteTarget("recepcao")).toEqual({ to: "/" });
  });
  it("horário específico não se repete em outro dia", () => {
    expect(
      scheduleMatches(
        { id: "s", active: true, specific_date: "2026-12-24", day_of_week: 4 },
        "2026-12-31",
      ),
    ).toBe(false);
  });
  it("folga disponível exige sobra de uma funcionária no ultrassom", () => {
    const rows = demoData().rows;
    rows.doctor_schedules = [
      { id: "s", active: true, has_ultrasound: true, specific_date: "2026-12-24" },
    ];
    rows.employees = [{ id: "e", active: true, department: "Recepção" }];
    expect(leaveCoverage(rows, "2026-12-24")).toEqual({
      ultrasound: true,
      remaining: 1,
      available: false,
    });
  });
});
