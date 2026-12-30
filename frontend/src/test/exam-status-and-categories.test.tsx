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
      screen.getByText(/aparecerá em Anexar Resultados até o anexo do PDF/i),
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

  it("em Exames e Laudos, status Realizado sai de Solicitações / Exames e aparece em Anexar Resultados com select pesquisável e informativo apenas laboratorial", async () => {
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

    // Switch to "Anexar Resultados" tab (badge count = 1: ONLY Laboratorial Em análise, NOT Ultrassonografia Realizado)
    const releaseTab = screen.getByRole("tab", { name: /Anexar Resultados/i });
    expect(releaseTab).toHaveTextContent("Anexar Resultados1");
    fireEvent.mouseDown(releaseTab);
    fireEvent.click(releaseTab);

    // Upper text and initial select placeholder "Selecionar paciente"
    expect(
      await screen.findByText("Selecione o paciente para anexar o seu resultado."),
    ).toBeInTheDocument();
    const patientSelect = screen.getByRole("combobox", { name: /Selecionar paciente/i });
    expect(patientSelect).toHaveTextContent("Selecionar paciente");
    expect(screen.queryByPlaceholderText(/Buscar paciente por nome ou CPF/i)).not.toBeInTheDocument();

    // Single informational box shows ONLY laboratorial patient (Ana Paula Oliveira, NOT Mariana Costa's ultrasound)
    const labInfoBox = screen.getByLabelText("Pacientes aguardando entrega dos resultados");
    expect(labInfoBox).toHaveTextContent("Pacientes aguardando entrega dos resultados");
    expect(labInfoBox).toHaveTextContent("Ana Paula Oliveira");
    expect(labInfoBox).not.toHaveTextContent("Mariana Costa");

    // Open searchable select: Ana Paula (laboratorial) shows count 1; Mariana (ultrasound only) shows NO pending count
    fireEvent.click(patientSelect);
    const anaOption = await screen.findByRole("option", { name: /Ana Paula Oliveira/i });
    expect(anaOption).toHaveTextContent("1");

    const searchInput = await screen.findByPlaceholderText(/Pesquisar nome do paciente/i);
    fireEvent.change(searchInput, { target: { value: "Mariana" } });

    const patientOption = await screen.findByRole("option", { name: /Mariana Costa/i });
    expect(patientOption).toHaveTextContent("Mariana Costa");
    expect(patientOption).not.toHaveTextContent("1");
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

    it("na aba Finalizados da fila, exibe botão Receituário e Docs para ultrassom finalizado e redireciona com paciente e médico", async () => {
      const finalizedUsgEntry = {
        ...clinicalDemoStore.queue[0]!,
        id: "q-usg-done-1",
        service_type: "ultrassom" as const,
        status: "finalizado" as const,
        finished_at: "2026-12-30T14:30:00Z",
        exam_result_id: "r-usg-done",
        exam_result: {
          id: "r-usg-done",
          title: "Ultrassonografia Abdominal Total",
          category: "Ultrassonografia",
          status: "Realizado",
          has_file: false,
        },
      };

      const absentEntry = {
        ...clinicalDemoStore.queue[0]!,
        id: "q-absent-1",
        patient_name: "Paciente Ausente",
        service_type: "ultrassom" as const,
        status: "ausente" as const,
      };

      vi.spyOn(queueService, "list").mockResolvedValue([finalizedUsgEntry, absentEntry]);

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

      const finishedTab = await screen.findByRole("tab", { name: /Finalizados/i });
      fireEvent.mouseDown(finishedTab, { button: 0, ctrlKey: false });
      fireEvent.click(finishedTab);

      const docsButtons = await screen.findAllByRole("button", { name: /Receituário e Docs/i });
      // Only finalized entry gets the button (not ausente)
      expect(docsButtons).toHaveLength(1);

      fireEvent.click(docsButtons[0]!);

      await waitFor(() => {
        expect(navigateMock).toHaveBeenCalledWith({
          to: "/documentos-clinicos",
          search: expect.objectContaining({
            patientId: finalizedUsgEntry.patient_id,
            patientName: finalizedUsgEntry.patient_name,
            doctorId: finalizedUsgEntry.doctor_id,
          }),
        });
      });
    });
  });

  describe("Gestão de Usuários e exclusão nos menus de três pontos", () => {
    it("oculta pacientes em Gestão de Usuários e permite excluir usuário pelo menu de três pontos", async () => {
      const qc = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      const clinic = demoData();
      clinic.role = "admin";
      clinic.userId = "u-admin";
      clinic.rows.user_roles = [
        {
          id: "u-admin",
          user_id: "u-admin",
          full_name: "Admin Principal",
          email: "admin@calazans.med.br",
          role: "admin",
          active: true,
        },
        {
          id: "u-tech",
          user_id: "u-tech",
          full_name: "Carla Técnica",
          email: "carla@gmail.com",
          role: "recepcao",
          active: true,
        },
        {
          id: "u-pac",
          user_id: "u-pac",
          full_name: "Paciente Invisível",
          email: "pac@gmail.com",
          role: "paciente",
          active: true,
        },
      ];
      qc.setQueryData(["clinic"], clinic);

      render(
        <QueryClientProvider client={qc}>
          <ClinicModule slug="usuarios" filters={{}} onFilter={vi.fn()} />
        </QueryClientProvider>,
      );

      expect(await screen.findByText("Admin Principal")).toBeInTheDocument();
      expect(screen.getByText("Carla Técnica")).toBeInTheDocument();
      expect(screen.queryByText("Paciente Invisível")).not.toBeInTheDocument();

      // Open three-dots menu on Carla Técnica's row (2nd trigger)
      const menuTriggers = screen.getAllByRole("button", { name: /Mais ações/i });
      fireEvent.keyDown(menuTriggers[1]!, { key: "Enter" });

      const deleteOption = await screen.findByRole("menuitem", { name: /Excluir usuário/i });
      fireEvent.click(deleteOption);

      const confirmBtn = await screen.findByRole("button", { name: /^Excluir usuário$/i });
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(screen.queryByText("Carla Técnica")).not.toBeInTheDocument();
      });
    });

    it("permite excluir exame pelo menu de três pontos em Exames e Laudos", async () => {
      const qc = new QueryClient({
        defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
      });
      const clinic = demoData();
      clinic.role = "admin";
      clinic.rows.exam_results = [
        {
          id: "ex-del-1",
          patient_id: clinic.rows.patients[0]!.id,
          patient_name: String(clinic.rows.patients[0]!["full_name"] ?? "Paciente"),
          doctor_id: clinic.rows.doctors[0]!.id,
          doctor_name: String(clinic.rows.doctors[0]!["full_name"] ?? "Médico"),
          category: "Laboratorial",
          title: "Exame Para Deletar",
          exam_date: "2026-12-30",
          status: "Em análise",
          has_file: false,
          file_path: null,
        },
      ];
      qc.setQueryData(["clinic"], clinic);

      render(
        <QueryClientProvider client={qc}>
          <ClinicModule slug="resultados" filters={{}} onFilter={vi.fn()} />
        </QueryClientProvider>,
      );

      expect(await screen.findByText("Exame Para Deletar")).toBeInTheDocument();

      const menuTrigger = screen.getByRole("button", { name: /Mais ações/i });
      fireEvent.keyDown(menuTrigger, { key: "Enter" });

      const deleteExamOption = await screen.findByRole("menuitem", { name: /Excluir exame/i });
      fireEvent.click(deleteExamOption);

      const confirmBtn = await screen.findByRole("button", { name: /^Excluir exame$/i });
      fireEvent.click(confirmBtn);

      await waitFor(() => {
        expect(screen.queryByText("Exame Para Deletar")).not.toBeInTheDocument();
      });
    });
  });
});
