import { lazy, Suspense } from "react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { ClinicLayout } from "@/components/ClinicLayout/ClinicLayout";
import { LoadingSkeleton } from "@/components/LoadingSkeleton/LoadingSkeleton";
import { Button } from "@/components/Button/Button";
import { clinicQuery, requireAuth, useClinic } from "@/lib/clinic-query";
import { clinicHead } from "@/lib/clinic-head";
import { getDefaultRouteTarget, hasCapability } from "@/lib/permissions";
import styles from "./Index.module.scss";

const Dashboard = lazy(() =>
  import("@/components/Dashboard/Dashboard").then((m) => ({ default: m.Dashboard })),
);
const ClinicModule = lazy(() =>
  import("@/components/ClinicModule/ClinicModule").then((m) => ({ default: m.ClinicModule })),
);

export const Route = createFileRoute("/")({
  beforeLoad: requireAuth,
  loader: async ({ context }) => {
    const data = await context.queryClient.ensureQueryData(clinicQuery);
    if (data.needsOnboarding) {
      throw redirect({ to: "/complete-registration", replace: true });
    }
    if (!hasCapability(data.role, "canAccessDashboard")) {
      throw redirect({
        ...getDefaultRouteTarget(data.role),
        replace: true,
      });
    }
    return data;
  },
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
      <Suspense fallback={<LoadingSkeleton variant="dashboard" />}>
        {data.role === "paciente" ? (
          <ClinicModule slug="portal" filters={{}} onFilter={() => {}} />
        ) : data.role === "medico" ? (
          <ClinicModule slug="agenda" filters={{}} onFilter={() => {}} />
        ) : (
          <Dashboard />
        )}
      </Suspense>
    </ClinicLayout>
  );
}
