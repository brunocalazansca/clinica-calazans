import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { fieldMap, RecordForm } from "@/components/RecordForm/RecordForm";
import { ClinicModule } from "@/components/ClinicModule/ClinicModule";
import { QueuePage } from "@/routes/Queue/Queue";
import type { ClinicData } from "@/lib/clinic";
import { demoData } from "@/lib/clinic-demo";
import { clinicalDemoStore } from "@/services/clinicalDemoStore";
import { queueService } from "@/services/queueService";

const navigateMock = vi.fn();

vi.mock("@tanstack/react-router", () => ({
  createFileRoute: () => () => ({}),
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
  useNavigate: () => navigateMock,
}));

vi.mock("@/components/ClinicLayout/ClinicLayout", () => ({
  ClinicLayout: ({ children }: { children: React.ReactNode }) => <div>{children}</div>,
}));

vi.mock("@/components/PinConfirmDialog/PinConfirmDialog", () => ({
  PinConfirmDialog: () => null,
}));

describe("Exames e Laudos — remoção de Endoscopia/Colonoscopia e fluxo Aguardando -> Realizado -> Disponível", () => {
  it("remove Endoscopia e Colonoscopia dos seletores e expõe os status válidos de exames", () => {
    const examCategoryOptions =
      fieldMap["resultados"]?.find((f) => f.key === "category")?.options ?? [];
    const examStatusOptions =
      fieldMap["resultados"]?.find((f) => f.key === "status")?.options ?? [];
    const agendaTypeOptions =
      fieldMap["agenda"]?.find((f) => f.key === "exam_or_consult_type")?.options ?? [];
    const scheduleTypeOptions =
      fieldMap["horarios"]?.find((f) => f.key === "service_type")?.options ?? [];

    expect(examCategoryOptions).not.toContain("Endoscopia");
    expect(examCategoryOptions).not.toContain("Colonoscopia");
    expect(agendaTypeOptions).not.toContain("Endoscopia");
    expect(agendaTypeOptions).not.toContain("Colonoscopia");
    expect(scheduleTypeOptions).not.toContain("Endoscopia");
    expect(scheduleTypeOptions).not.toContain("Colonoscopia");

    expect(examStatusOptions).toEqual([
      "Em análise",
      "Entregue",
      "Aguardando",
      "Realizado",
      "Disponível",
    ]);
  });

  it("exibe texto auxiliar de Em análise para Laboratorial e Aguardando -> Realizado -> Disponível para Ultrassonografia", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    queryClient.setQueryData(["clinic"], demoData());

    const { rerender } = render(
      <QueryClientProvider client={queryClient}>
        <RecordForm
          slug="resultados"
          initialValues={{ category: "Laboratorial" }}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );

    expect(
      screen.getByText(/aparecerá em Lançar Resultados até o anexo do PDF/i),
    ).toBeInTheDocument();

    rerender(
      <QueryClientProvider client={queryClient}>
        <RecordForm
          slug="resultados"
          initialValues={{ category: "Ultrassonografia" }}
          onClose={vi.fn()}
        />
      </QueryClientProvider>,
    );

    expect(screen.getByText(/Ao confirmar o atendimento, passa para/i)).toBeInTheDocument();
  });

  it("Portal do Paciente oculta Em análise e Aguardando, exibe Realizado sem botões de download e permite baixar Entregue/Disponível", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const clinic = demoData();
    clinic.role = "paciente";
    clinic.rows.exam_results.push({
      id: "r-usg-waiting",
      patient_id: "p1",
      doctor_id: "d3",
      title: "Ultrassom Aguardando Atendimento",
      category: "Ultrassonografia",
      exam_date: "2026-12-30",
      status: "Aguardando",
      has_file: false,
      file_path: null,
    });
    queryClient.setQueryData(["clinic"], clinic);

    render(
      <QueryClientProvider client={queryClient}>
        <ClinicModule slug="portal" filters={{}} onFilter={vi.fn()} />
      </QueryClientProvider>,
    );

    // Em análise ("Glicemia de jejum") and Aguardando MUST NOT appear in patient portal
    expect(screen.queryByText("Glicemia de jejum")).not.toBeInTheDocument();
    expect(screen.queryByText("Ultrassom Aguardando Atendimento")).not.toBeInTheDocument();

    // Realizado ("Ultrassom de tireoide") appears with presencial message and NO download button for it
    expect(screen.getByText("Ultrassom de tireoide")).toBeInTheDocument();
    expect(screen.getByText("Realizado")).toBeInTheDocument();
    expect(
      screen.getByText(
        /Exame realizado e entregue presencialmente\. Caso precise de cópia digital, solicite na recepção\./i,
      ),
    ).toBeInTheDocument();

    // Entregue & Disponível appear with download/view buttons (3 exams have files in demoData: r1, r2, r4)
    expect(screen.getByText("Hemograma completo")).toBeInTheDocument();
    expect(screen.getByText("Ultrassom abdominal")).toBeInTheDocument();
    expect(screen.getByText("Disponível")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Baixar Laudo/i })).toHaveLength(3);
    expect(screen.getAllByRole("button", { name: /Visualizar/i })).toHaveLength(3);
  });

  it("em Exames e Laudos, status Realizado sai de Solicitações / Exames e aparece em Lançar Resultados", async () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const clinic = demoData();
    clinic.role = "recepcao";
    queryClient.setQueryData(["clinic"], clinic);

    render(
      <QueryClientProvider client={queryClient}>
        <ClinicModule slug="resultados" filters={{}} onFilter={vi.fn()} />
      </QueryClientProvider>,
    );

    // "Ultrassom de tireoide" has status "Realizado" in demoData -> MUST NOT appear in Solicitações / Exames
    expect(screen.queryByText("Ultrassom de tireoide")).not.toBeInTheDocument();
    // "Hemograma completo" (Entregue) and "Glicemia de jejum" (Em análise) remain in Solicitações / Exames
    expect(screen.getByText("Hemograma completo")).toBeInTheDocument();
    expect(screen.getByText("Glicemia de jejum")).toBeInTheDocument();

    // Switch to "Lançar Resultados" tab (badge count = 2: 1 Em análise + 1 Realizado)
    const releaseTab = screen.getByRole("tab", { name: /Lançar Resultados/i });
    expect(releaseTab).toHaveTextContent("2");
    fireEvent.mouseDown(releaseTab);
    fireEvent.click(releaseTab);

    // Select patient Mariana Costa ("p1") who owns "Ultrassom de tireoide" (Realizado)
    const patientOption = await screen.findByRole("option", { name: /Mariana Costa/i });
    fireEvent.click(patientOption);

    expect(await screen.findByText("Ultrassom de tireoide")).toBeInTheDocument();
    expect(screen.getByText("Realizado")).toBeInTheDocument();
  });

  describe("Fila de Atendimento — Ultrassom sem tela de atendimento", () => {
    const queueSnapshot = clinicalDemoStore.queue.map((item) => ({
      ...item,
      ...(item.exam_result ? { exam_result: { ...item.exam_result } } : {}),
    }));

    afterEach(() => {
      vi.restoreAllMocks();
      navigateMock.mockReset();
      clinicalDemoStore.queue.splice(
        0,
        clinicalDemoStore.queue.length,
        ...queueSnapshot.map((item) => ({
          ...item,
          ...(item.exam_result ? { exam_result: { ...item.exam_result } } : {}),
        })),
      );
    });

    it("ao clicar em Chamar um ultrassom como médico designado, abre modal de confirmação sem navegar para /prontuarios e atualiza para Realizado", async () => {
      const queryClient = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      const clinic = demoData();
      clinic.role = "medico";
      const linkedExamId = clinicalDemoStore.queue[0]?.exam_result_id ?? "r-usg-queue";
      clinic.rows.exam_results = clinic.rows.exam_results.map((r) =>
        r.id === linkedExamId
          ? {
              ...r,
              category: "Ultrassonografia",
              status: "Aguardando",
              has_file: false,
              file_path: null,
            }
          : r,
      );
      queryClient.setQueryData(["clinic"], clinic);

      vi.spyOn(queueService, "list").mockImplementation(async () =>
        clinicalDemoStore.queue.map((item) => ({ ...item })),
      );
      const updateStatusSpy = vi
        .spyOn(queueService, "updateStatus")
        .mockImplementation(async (id, payload) => {
          const target = clinicalDemoStore.queue.find((q) => q.id === id)!;
          target.status = payload.status;
          return { ...target };
        });

      render(
        <QueryClientProvider client={queryClient}>
          <QueuePage />
        </QueryClientProvider>,
      );

      const callButton = await screen.findByRole("button", { name: /^Chamar$/i });
      fireEvent.click(callButton);

      // Must open confirmation modal instead of navigating to /prontuarios or updating status before confirmation
      expect(navigateMock).not.toHaveBeenCalled();
      expect(updateStatusSpy).not.toHaveBeenCalled();
      expect(
        await screen.findByText(/Confirmar atendimento de ultrassonografia\?/i),
      ).toBeInTheDocument();

      fireEvent.click(screen.getByRole("button", { name: /Confirmar atendimento/i }));

      await waitFor(() => {
        expect(updateStatusSpy).toHaveBeenCalledWith("q-1", { status: "finalizado" });
      });

      expect(navigateMock).not.toHaveBeenCalled();
      expect(clinicalDemoStore.queue[0]?.exam_result?.status).toBe("Realizado");
      const updatedClinic = queryClient.getQueryData<ClinicData>(["clinic"]);
      const updatedExam = updatedClinic?.rows.exam_results.find((r) => r.id === linkedExamId);
      expect(updatedExam?.["status"]).toBe("Realizado");
    });

    it("apenas Técnico(a) de Laboratório vê e aciona Chamar para exame laboratorial na fila, sem abrir /prontuarios", async () => {
      const labEntry = {
        ...clinicalDemoStore.queue[0]!,
        id: "q-lab-1",
        service_type: "laboratorial" as const,
        status: "aguardando" as const,
        exam_result_id: "r3",
        exam_result: {
          id: "r3",
          title: "Glicemia de jejum",
          category: "Laboratorial",
          status: "Em análise",
          has_file: false,
        },
      };

      vi.spyOn(queueService, "list").mockResolvedValue([labEntry]);
      const updateStatusSpy = vi
        .spyOn(queueService, "updateStatus")
        .mockImplementation(async (_id, payload) => ({ ...labEntry, status: payload.status }));

      // 1. Médico CANNOT see Chamar on laboratorial row
      const medicoQc = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      const medicoClinic = demoData();
      medicoClinic.role = "medico";
      medicoQc.setQueryData(["clinic"], medicoClinic);

      const { unmount } = render(
        <QueryClientProvider client={medicoQc}>
          <QueuePage />
        </QueryClientProvider>,
      );

      expect(await screen.findByText("Laboratorial")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /^Chamar$/i })).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Chamar próximo/i })).toBeDisabled();
      unmount();

      // 2. Técnico(a) de Laboratório (role recepcao) CAN call laboratorial without opening /prontuarios
      const labTechQc = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      const labTechClinic = demoData();
      labTechClinic.role = "recepcao";
      labTechQc.setQueryData(["clinic"], labTechClinic);

      render(
        <QueryClientProvider client={labTechQc}>
          <QueuePage />
        </QueryClientProvider>,
      );

      const callButton = await screen.findByRole("button", { name: /^Chamar$/i });
      fireEvent.click(callButton);

      await waitFor(() => {
        expect(updateStatusSpy).toHaveBeenCalledWith("q-lab-1", { status: "chamado" });
      });
      expect(navigateMock).not.toHaveBeenCalled();
    });

    it("somente o exame clínico redireciona para /prontuarios ao clicar em Chamar", async () => {
      const clinicalEntry = {
        ...clinicalDemoStore.queue[0]!,
        id: "q-clin-1",
        service_type: "clinico" as const,
        status: "aguardando" as const,
        exam_result_id: "r-clin-1",
        exam_result: {
          id: "r-clin-1",
          title: "Exame Clínico",
          category: "Clínico",
          status: "Realizado",
          has_file: false,
        },
      };

      vi.spyOn(queueService, "list").mockResolvedValue([clinicalEntry]);
      vi.spyOn(queueService, "updateStatus").mockImplementation(async (_id, payload) => ({
        ...clinicalEntry,
        status: payload.status,
      }));

      const medicoQc = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      const medicoClinic = demoData();
      medicoClinic.role = "medico";
      medicoQc.setQueryData(["clinic"], medicoClinic);

      render(
        <QueryClientProvider client={medicoQc}>
          <QueuePage />
        </QueryClientProvider>,
      );

      const callButton = await screen.findByRole("button", { name: /^Chamar$/i });
      fireEvent.click(callButton);

      await waitFor(() => {
        expect(navigateMock).toHaveBeenCalledWith({
          to: "/prontuarios",
          search: expect.objectContaining({
            queueEntryId: "q-clin-1",
            patientId: clinicalEntry.patient_id,
          }),
        });
      });
    });
  });
});
