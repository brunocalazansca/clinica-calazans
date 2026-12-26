import { createFileRoute } from "@tanstack/react-router";
import { ClinicLayout } from "@/components/ClinicLayout/ClinicLayout";
import { Dashboard } from "@/components/Dashboard/Dashboard";
import { ClinicModule } from "@/components/ClinicModule/ClinicModule";
import { LoadingSkeleton } from "@/components/LoadingSkeleton/LoadingSkeleton";
import { Button } from "@/components/Button/Button";
import { clinicQuery, requireAuth, useClinic } from "@/lib/clinic-query";
import { clinicHead } from "@/lib/clinic-head";
import styles from "./Index.module.scss";

export const Route = createFileRoute("/")({
  beforeLoad: requireAuth,
  loader: ({ context }) => context.queryClient.ensureQueryData(clinicQuery),
  head: () => clinicHead("", "Gestão integrada de atendimentos, exames, financeiro e equipe."),
  component: Home,
  pendingComponent: () => <LoadingSkeleton variant="page" />,
  errorComponent: ({ reset }) => (
    <main className={styles.screen}>
      <div className={styles.card}>
        <h1 className={styles.title}>Não foi possível carregar o sistema</h1>
        <p className={styles.description}>
          Ocorreu um problema ao carregar os dados da clínica. Tente novamente em instantes.
        </p>
        <Button className={styles.actionBtn} onClick={reset}>
          Tentar novamente
        </Button>
      </div>
    </main>
  ),
  notFoundComponent: () => <main className={styles.notFound}>Página não encontrada.</main>,
});

function Home() {
  const data = useClinic();
  return (
    <ClinicLayout
      active={data.role === "paciente" ? "portal" : data.role === "medico" ? "agenda" : "dashboard"}
      title={
        data.role === "paciente"
          ? "Portal do paciente"
          : data.role === "medico"
            ? "Agenda médica"
            : "Dashboard"
      }
    >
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
