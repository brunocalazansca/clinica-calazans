import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { fieldMap, RecordForm } from "@/components/RecordForm/RecordForm";
import { ClinicModule } from "@/components/ClinicModule/ClinicModule";
import { demoData } from "@/lib/clinic-demo";

vi.mock("@tanstack/react-router", () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
  useNavigate: () => vi.fn(),
}));

describe("Exames e Laudos — remoção de Endoscopia/Colonoscopia e máquina de 4 status", () => {
  it("remove Endoscopia, Colonoscopia e Disponível de todos os seletores de criação", () => {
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

    expect(examStatusOptions).not.toContain("Disponível");
    expect(examStatusOptions).toEqual(["Em análise", "Entregue", "Realizado", "Enviado"]);
  });

  it("exibe texto auxiliar de Em análise para Laboratorial e Realizado para Ultrassonografia no modal Novo exame", () => {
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

    expect(
      screen.getByText(/Você pode enviar o arquivo depois se precisar/i),
    ).toBeInTheDocument();
  });

  it("Portal do Paciente oculta Em análise, exibe Realizado sem botões de download e permite baixar Entregue/Enviado", () => {
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
    });
    const clinic = demoData();
    clinic.role = "paciente";
    queryClient.setQueryData(["clinic"], clinic);

    render(
      <QueryClientProvider client={queryClient}>
        <ClinicModule slug="portal" filters={{}} onFilter={vi.fn()} />
      </QueryClientProvider>,
    );

    // Em análise ("Glicemia de jejum") MUST NOT appear in patient portal
    expect(screen.queryByText("Glicemia de jejum")).not.toBeInTheDocument();

    // Realizado ("Ultrassom de tireoide") appears with presencial message and NO download button for it
    expect(screen.getByText("Ultrassom de tireoide")).toBeInTheDocument();
    expect(screen.getByText("Realizado")).toBeInTheDocument();
    expect(
      screen.getByText(
        /Exame realizado e entregue presencialmente\. Caso precise de cópia digital, solicite na recepção\./i,
      ),
    ).toBeInTheDocument();

    // Entregue & Enviado appear with download/view buttons (3 exams have files in demoData: r1, r2, r4)
    expect(screen.getByText("Hemograma completo")).toBeInTheDocument();
    expect(screen.getByText("Ultrassom abdominal")).toBeInTheDocument();
    expect(screen.getByText("Enviado")).toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: /Baixar Laudo/i })).toHaveLength(3);
    expect(screen.getAllByRole("button", { name: /Visualizar/i })).toHaveLength(3);
    expect(screen.queryByText("Disponível")).not.toBeInTheDocument();
  });
});
