import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { DateInput, DateTimeInput } from "@/components/DateInput/DateInput";
import {
  formatDateBr,
  formatDateTimeBr,
  formatEmbeddedIsoDates,
  formatMonthBr,
  isoToBrDate,
  maskBrDate,
  parseBrDateToIso,
} from "@/lib/date";

describe("Utilitários de data brasileira (DD/MM/AAAA)", () => {
  it("converte datas ISO (YYYY-MM-DD) para DD/MM/AAAA sem deslocamento de fuso", () => {
    expect(formatDateBr("2026-12-29")).toBe("29/12/2026");
    expect(formatDateBr("2026-01-05")).toBe("05/01/2026");
    expect(formatDateBr("29/12/2026")).toBe("29/12/2026");
    expect(formatDateBr("")).toBe("—");
    expect(formatDateBr(null)).toBe("—");
  });

  it("formata timestamps e meses no padrão brasileiro", () => {
    expect(formatDateTimeBr("2026-12-29T15:30:00Z")).toMatch(/^\d{2}\/\d{2}\/\d{4}/);
    expect(formatMonthBr("2026-12")).toBe("12/2026");
    expect(formatEmbeddedIsoDates("Prontuário · 2026-12-29")).toBe("Prontuário · 29/12/2026");
  });

  it("valida datas brasileiras reais e rejeita datas impossíveis", () => {
    expect(parseBrDateToIso("29/12/2026")).toBe("2026-12-29");
    expect(parseBrDateToIso("29/02/2024")).toBe("2024-02-29");
    expect(parseBrDateToIso("29/02/2026")).toBe("");
    expect(parseBrDateToIso("31/04/2026")).toBe("");
    expect(parseBrDateToIso("13/25/2026")).toBe("");
    expect(isoToBrDate("2026-07-04")).toBe("04/07/2026");
  });

  it("aplica máscara dd/mm/aaaa na digitação e converte ISO colado", () => {
    expect(maskBrDate("29122026")).toBe("29/12/2026");
    expect(maskBrDate("0501")).toBe("05/01");
    expect(maskBrDate("2026-05-14")).toBe("14/05/2026");
  });
});

describe("Componentes DateInput e DateTimeInput (DD/MM/AAAA)", () => {
  it("exibe valor ISO no formato DD/MM/AAAA e emite ISO ao digitar data brasileira", () => {
    const onChange = vi.fn();
    render(<DateInput aria-label="Data do exame" value="2026-12-29" onChange={onChange} />);

    const input = screen.getByLabelText("Data do exame") as HTMLInputElement;
    expect(input.value).toBe("29/12/2026");

    fireEvent.change(input, { target: { value: "05032027" } });
    expect(input.value).toBe("05/03/2027");
    expect(onChange).toHaveBeenCalledWith("2027-03-05");
  });

  it("restaura a última data válida no blur quando o usuário digita uma data inválida", () => {
    const onChange = vi.fn();
    render(<DateInput aria-label="Data" value="2026-12-29" onChange={onChange} />);

    const input = screen.getByLabelText("Data") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "31022026" } });
    expect(onChange).not.toHaveBeenCalled();

    fireEvent.blur(input);
    expect(input.value).toBe("29/12/2026");
  });

  it("DateTimeInput exibe DD/MM/AAAA e hora 24h HH:mm mantendo payload ISO", () => {
    const onChange = vi.fn();
    render(
      <DateTimeInput aria-label="Movimentação" value="2026-12-29T14:35" onChange={onChange} />,
    );

    const dateInput = screen.getByLabelText("Movimentação (data)") as HTMLInputElement;
    const timeInput = screen.getByLabelText("Movimentação (hora)") as HTMLInputElement;
    expect(dateInput.value).toBe("29/12/2026");
    expect(timeInput.value).toBe("14:35");

    fireEvent.change(dateInput, { target: { value: "10012027" } });
    expect(onChange).toHaveBeenCalledWith("2027-01-10T14:35");
  });
});
