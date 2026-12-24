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
import { demoData } from "@/lib/clinic-demo";
describe("Permissões das telas e escala", () => {
  it("paciente só pode solicitar agenda e acessar seu portal", () => {
    expect(canWrite("agenda", "paciente")).toBe(true);
    expect(canWrite("resultados", "paciente")).toBe(false);
    expect(allowed("financeiro", "paciente")).toBe(false);
  });
  it("médico consulta sem alterar cadastros", () => {
    expect(allowed("agenda", "medico")).toBe(true);
    expect(canWrite("agenda", "medico")).toBe(false);
  });
  it("recepção consulta seu saldo sem ajustar o ponto nem gerir usuários", () => {
    expect(allowed("horas", "recepcao")).toBe(true);
    expect(canWrite("ponto", "recepcao")).toBe(false);
    expect(allowed("usuarios", "recepcao")).toBe(false);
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
