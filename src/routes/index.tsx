import { createFileRoute, ClientOnly } from "@tanstack/react-router";
import { ClinicLayout, clinicQuery, useClinic } from "@/components/clinic/layout";
import { Dashboard } from "@/components/clinic/dashboard";
import { ClinicModule } from "@/components/clinic/module";
import { clinicHead } from "@/lib/clinic-head";
export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(clinicQuery),
  head: () =>
    clinicHead("Visão geral", "Gestão integrada de atendimentos, exames, financeiro e equipe."),
  component: () => (
    <ClientOnly fallback={<main className="loading-page">Carregando a clínica…</main>}>
      <Home />
    </ClientOnly>
  ),
  pendingComponent: () => <main className="loading-page">Carregando a clínica…</main>,
  errorComponent: ({ reset }) => (
    <main className="loading-page">
      <h1>Não foi possível carregar a clínica</h1>
      <button onClick={reset}>Tentar novamente</button>
    </main>
  ),
  notFoundComponent: () => <main>Clínica não encontrada</main>,
});
function Home() {
  const data = useClinic();
  return (
    <ClinicLayout>
      {data.role === "paciente" ? (
        <ClinicModule slug="portal" filters={{}} onFilter={() => {}} />
      ) : data.role === "medico" ? (
        <ClinicModule slug="agenda" filters={{}} onFilter={() => {}} />
      ) : (
        <Dashboard />
      )}
    </ClinicLayout>
  );
}
