import { createFileRoute, notFound, Link, ClientOnly } from "@tanstack/react-router";
import { z } from "zod";
import { modules, allowed } from "@/lib/clinic";
import { ClinicLayout, clinicQuery, useClinic } from "@/components/clinic/layout";
import { ClinicModule } from "@/components/clinic/module";
import { clinicHead } from "@/lib/clinic-head";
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
  loader: ({ context, params }) => {
    if (!modules.some((m) => m.slug === params.module)) throw notFound();
    return context.queryClient.ensureQueryData(clinicQuery);
  },
  head: ({ params }) => {
    const m = modules.find((m) => m.slug === params.module);
    return clinicHead(m?.label ?? "Módulo", m?.description ?? "Gestão da clínica");
  },
  component: () => (
    <ClientOnly fallback={<main className="loading-page">Carregando módulo…</main>}>
      <ModulePage />
    </ClientOnly>
  ),
  pendingComponent: () => <main className="loading-page">Carregando módulo…</main>,
  notFoundComponent: () => (
    <main className="loading-page">
      <h1>Módulo não encontrado</h1>
      <Link to="/">Voltar ao início</Link>
    </main>
  ),
  errorComponent: () => (
    <main className="loading-page">
      <h1>Não foi possível abrir este módulo</h1>
      <Link to="/">Voltar ao início</Link>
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
        <ClinicModule
          slug={module}
          filters={filters}
          onFilter={(next) => {
            void navigate({ search: (prev) => ({ ...prev, ...next }) });
          }}
        />
      ) : (
        <section className="panel empty-state">
          <h1>Acesso restrito</h1>
          <p>Seu perfil não tem permissão para este módulo.</p>
          <Link to="/">Voltar à minha área</Link>
        </section>
      )}
    </ClinicLayout>
  );
}
