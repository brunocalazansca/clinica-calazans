import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLINICAL_EXAM_DEFAULT_TITLE,
  CLINICAL_EXAM_FIXED_PRICE,
  fieldMap,
  RecordForm,
} from "@/components/RecordForm/RecordForm";
import type { ClinicData } from "@/lib/clinic";
import { demoData } from "@/lib/clinic-demo";
import { clinicalDemoStore } from "@/services/clinicalDemoStore";

describe("Novo exame - categoria Clínico e lançamento automático no caixa", () => {
  const initialQueueSnapshot = [...clinicalDemoStore.queue];

  afterEach(() => {
    clinicalDemoStore.queue.splice(0, clinicalDemoStore.queue.length, ...initialQueueSnapshot);
  });

  it("inclui Clínico nas opções de categoria com preço único de R$ 150,00", () => {
    const categoryField = fieldMap["resultados"]?.find((f) => f.key === "category");
    expect(categoryField?.options).toContain("Clínico");
    expect(CLINICAL_EXAM_FIXED_PRICE).toBe(150);
  });

  it("exibe valor único de R$ 150,00, envia para a fila e lança automaticamente no caixa ao cadastrar", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const clinic = demoData();
    const initialFinanceCount = clinic.rows.financial_transactions.length;
    queryClient.setQueryData(["clinic"], clinic);

    const onClose = vi.fn();
    const initialQueueLength = clinicalDemoStore.queue.length;

    render(
      <QueryClientProvider client={queryClient}>
        <RecordForm
          slug="resultados"
          initialValues={{
            patient_id: "p1",
            doctor_id: "d1",
            category: "Clínico",
          }}
          onClose={onClose}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText("Preço único")).toBeInTheDocument();
    expect(screen.getAllByText(/150,00/).length).toBeGreaterThanOrEqual(1);

    const queueSwitch = screen.getByRole("switch", {
      name: /Enviar automaticamente para a Fila de Atendimento/i,
    });
    expect(queueSwitch).toBeChecked();

    const cashSwitch = screen.getByRole("switch", {
      name: /Lançar automaticamente no caixa do dia/i,
    });
    expect(cashSwitch).toBeChecked();

    fireEvent.click(screen.getByRole("button", { name: /Salvar registro/i }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    expect(clinicalDemoStore.queue.length).toBe(initialQueueLength + 1);
    const createdEntry = clinicalDemoStore.queue[0];
    expect(createdEntry?.patient_id).toBe("p1");
    expect(createdEntry?.doctor_id).toBe("d1");
    expect(createdEntry?.service_type).toBe("clinico");
    expect(createdEntry?.status).toBe("aguardando");
    expect(createdEntry?.exam_result?.category).toBe("Clínico");
    expect(createdEntry?.exam_result?.title).toBe(CLINICAL_EXAM_DEFAULT_TITLE);

    const updatedClinic = queryClient.getQueryData<ClinicData>(["clinic"]);
    expect(updatedClinic?.rows.financial_transactions.length).toBe(initialFinanceCount + 1);
    const createdTx = updatedClinic?.rows.financial_transactions[0];
    expect(createdTx?.["exam_result_id"]).toBe(createdEntry?.exam_result_id);
    expect(createdTx?.["financial_category"]).toBe("Clínico");
    expect(createdTx?.["payment_method"]).toBe("Dinheiro");
    expect(createdTx?.["amount"]).toBe(150);
  });

  it("permite desativar lançamento no caixa e exibe aviso de cortesia/retorno sem gerar transação", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const clinic = demoData();
    const initialFinanceCount = clinic.rows.financial_transactions.length;
    queryClient.setQueryData(["clinic"], clinic);

    const onClose = vi.fn();

    render(
      <QueryClientProvider client={queryClient}>
        <RecordForm
          slug="resultados"
          initialValues={{
            patient_id: "p1",
            doctor_id: "d1",
            category: "Clínico",
          }}
          onClose={onClose}
        />
      </QueryClientProvider>,
    );

    const cashSwitch = screen.getByRole("switch", {
      name: /Lançar automaticamente no caixa do dia/i,
    });
    fireEvent.click(cashSwitch);

    expect(cashSwitch).not.toBeChecked();
    expect(
      screen.getByText(/Use apenas para retorno, cortesia ou exame já lançado manualmente/i),
    ).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Salvar registro/i }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    const updatedClinic = queryClient.getQueryData<ClinicData>(["clinic"]);
    expect(updatedClinic?.rows.financial_transactions.length).toBe(initialFinanceCount);
  });

  it("aplica preço de combo (RN-017) para 2+ exames laboratoriais e registra transações vinculadas", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const clinic = demoData();
    clinic.rows.exam_catalog = [
      {
        id: "lab-1",
        name: "Hemograma",
        financial_category: "Laboratorial",
        price_cash: 25,
        price_cash_bundle: 15,
        price_card: 28,
        price_card_bundle: 18,
        active: true,
      },
      {
        id: "lab-2",
        name: "Glicemia Jejum",
        financial_category: "Laboratorial",
        price_cash: 30,
        price_cash_bundle: 15,
        price_card: 32,
        price_card_bundle: 18,
        active: true,
      },
    ];
    const initialFinanceCount = clinic.rows.financial_transactions.length;
    queryClient.setQueryData(["clinic"], clinic);

    const onClose = vi.fn();

    render(
      <QueryClientProvider client={queryClient}>
        <RecordForm
          slug="resultados"
          initialValues={{
            patient_id: "p1",
            category: "Laboratorial",
          }}
          onClose={onClose}
        />
      </QueryClientProvider>,
    );

    // Laboratorial exams MUST NOT ask to select a doctor
    expect(screen.queryByLabelText(/^Médico/i)).not.toBeInTheDocument();

    fireEvent.click(screen.getByLabelText(/Hemograma/i));
    fireEvent.click(screen.getByLabelText(/Glicemia Jejum/i));

    expect(screen.getAllByText(/Preço de combo\/pacote/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText(/30,00/).length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByRole("button", { name: /Salvar registro/i }));

    await waitFor(() => {
      expect(onClose).toHaveBeenCalledTimes(1);
    });

    const updatedClinic = queryClient.getQueryData<ClinicData>(["clinic"]);
    expect(updatedClinic?.rows.financial_transactions.length).toBe(initialFinanceCount + 2);
    const addedTxs = updatedClinic?.rows.financial_transactions.slice(0, 2) ?? [];
    expect(addedTxs.map((t) => t["amount"])).toEqual([15, 15]);
    expect(addedTxs[0]?.["exam_result_id"]).toBeTruthy();
    expect(addedTxs[0]?.["exam_result_id"]).toBe(addedTxs[1]?.["exam_result_id"]);
    expect(clinicalDemoStore.queue[0]?.doctor_id).toBeNull();
    expect(updatedClinic?.rows.exam_results[0]?.["doctor_id"]).toBeNull();
  });
});
