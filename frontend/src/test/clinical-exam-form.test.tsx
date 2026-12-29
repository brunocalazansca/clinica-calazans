import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CLINICAL_EXAM_DEFAULT_TITLE,
  CLINICAL_EXAM_FIXED_PRICE,
  fieldMap,
  RecordForm,
} from "@/components/RecordForm/RecordForm";
import { demoData } from "@/lib/clinic-demo";
import { clinicalDemoStore } from "@/services/clinicalDemoStore";

describe("Novo exame - categoria Clínico", () => {
  const initialQueueSnapshot = [...clinicalDemoStore.queue];

  afterEach(() => {
    clinicalDemoStore.queue.splice(0, clinicalDemoStore.queue.length, ...initialQueueSnapshot);
  });

  it("inclui Clínico nas opções de categoria com preço único de R$ 150,00", () => {
    const categoryField = fieldMap["resultados"]?.find((f) => f.key === "category");
    expect(categoryField?.options).toContain("Clínico");
    expect(CLINICAL_EXAM_FIXED_PRICE).toBe(150);
  });

  it("exibe valor único de R$ 150,00 e envia automaticamente para a fila ao cadastrar", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const clinic = demoData();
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
    expect(screen.getByText(/150,00/)).toBeInTheDocument();

    const queueSwitch = screen.getByRole("switch", {
      name: /Enviar automaticamente para a Fila de Atendimento/i,
    });
    expect(queueSwitch).toBeChecked();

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
  });
});
