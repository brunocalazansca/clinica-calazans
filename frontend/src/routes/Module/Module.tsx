import { lazy, Suspense } from "react";
import { createFileRoute, notFound, Link } from "@tanstack/react-router";
import { ShieldAlert } from "lucide-react";
import { z } from "zod";
import { modules, allowed } from "@/lib/clinic";
import { ClinicLayout } from "@/components/ClinicLayout/ClinicLayout";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton/LoadingSkeleton";
import { Button } from "@/components/Button/Button";
import { enforceModuleAccess, requireAuth, useClinic } from "@/lib/clinic-query";
import { clinicHead } from "@/lib/clinic-head";
import styles from "./Module.module.scss";

const ClinicModule = lazy(() =>
  import("@/components/ClinicModule/ClinicModule").then((m) => ({ default: m.ClinicModule })),
);

export const Route = createFileRoute("/$module")({
  validateSearch: z.object({
    q: z.string().optional(),
    date: z.string().optional(),
    month: z.string().optional(),
    status: z.string().optional(),
    category: z.string().optional(),
    payment: z.string().optional(),
    employee: z.string().optional(),
    page: z.number().optional(),
  }),
  beforeLoad: requireAuth,
  loader: ({ context, params }) => {
    if (!modules.some((m) => m.slug === params.module)) throw notFound();
    return enforceModuleAccess(context.queryClient, params.module);
  },
  head: ({ params }) => {
    const m = modules.find((m) => m.slug === params.module);
    return clinicHead(m?.label ?? "Módulo", m?.description ?? "Gestão da clínica");
  },
  component: ModulePage,
  pendingComponent: () => <LoadingSkeleton variant="page" />,
  notFoundComponent: () => (
    <main className={styles.screen}>
      <div className={styles.card}>
        <h1 className={styles.title}>Módulo não encontrado</h1>
        <p className={styles.description}>O endereço solicitado não existe no sistema.</p>
        <Button className={styles.actionBtn} asChild>
          <Link to="/">Voltar ao início</Link>
        </Button>
      </div>
    </main>
  ),
  errorComponent: () => (
    <main className={styles.screen}>
      <div className={styles.card}>
        <h1 className={styles.title}>Não foi possível abrir este módulo</h1>
        <p className={styles.description}>
          Verifique sua conexão ou retorne ao painel principal.
        </p>
        <Button className={styles.actionBtn} asChild>
          <Link to="/">Voltar ao início</Link>
        </Button>
      </div>
    </main>
  ),
});

function ModulePage() {
  const { module } = Route.useParams();
  const filters = Route.useSearch();
  const navigate = Route.useNavigate();
  const data = useClinic();
  const info = modules.find((m) => m.slug === module);

  return (
    <ClinicLayout active={module} title={info?.label ?? "Módulo"}>
      {allowed(module, data.role) ? (
        <Suspense fallback={<LoadingSkeleton variant="table" />}>
          <ClinicModule
            slug={module}
            filters={filters}
            onFilter={(next) => {
              void navigate({ search: (prev) => ({ ...prev, ...next }) });
            }}
          />
        </Suspense>
      ) : (
        <section className={styles.restrictedCard}>
          <EmptyState
            icon={ShieldAlert}
            title="Acesso restrito"
            description="Seu perfil atual não possui permissão para acessar este módulo."
            action={
              <Button asChild>
                <Link to="/">Voltar à minha área</Link>
              </Button>
            }
          />
        </section>
      )}
    </ClinicLayout>
  );
}
