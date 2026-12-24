import { useEffect, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { queryOptions, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import {
  Activity,
  ArrowUpRight,
  Bell,
  CalendarDays,
  ChevronDown,
  ChevronLeft,
  CircleHelp,
  ClipboardList,
  Clock3,
  FileHeart,
  HandCoins,
  HeartPulse,
  LayoutDashboard,
  Menu,
  PanelLeftClose,
  Search,
  Settings2,
  ShieldCheck,
  Stethoscope,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { getClinicData } from "@/lib/clinic.functions";
import { allowed, type ClinicData } from "@/lib/clinic";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
export const clinicQuery = queryOptions({
  queryKey: ["clinic"],
  queryFn: () => getClinicData(),
  staleTime: 30_000,
});
export function useClinic() {
  return useSuspenseQuery(clinicQuery).data;
}
const nav: ReadonlyArray<{
  heading: string;
  items: ReadonlyArray<readonly [string, string, LucideIcon]>;
}> = [
  {
    heading: "CLÍNICA",
    items: [
      ["agenda", "Agenda médica", CalendarDays],
      ["pacientes", "Pacientes", Users],
      ["resultados", "Resultados de exames", FileHeart],
      ["medicos", "Médicos", Stethoscope],
    ],
  },
  {
    heading: "FINANCEIRO",
    items: [
      ["financeiro", "Visão financeira", Wallet],
      ["caixa", "Fechamento de caixa", ClipboardList],
      ["procedimentos", "Exames e preços", HandCoins],
    ],
  },
  {
    heading: "EQUIPE",
    items: [
      ["funcionarios", "Funcionários", Users],
      ["ponto", "Registro de ponto", Clock3],
      ["horas", "Banco de horas", Clock3],
      ["folgas", "Escala de folgas", CalendarDays],
      ["vales", "Vales e adiantamentos", HandCoins],
    ],
  },
] as const;
export function Brand({ variant = "sidebar" }: { variant?: "sidebar" | "auth" }) {
  return (
    <div className={`brand ${variant === "auth" ? "brand-auth" : ""}`}>
      <span className="brand-logo-wrap">
        <img
          src="/calazans-logo.png"
          alt="Logo Calazans Medicina e Diagnóstico"
          className="brand-logo"
        />
      </span>
      <div className="brand-text">
        <strong>CALAZANS</strong>
        <small>MEDICINA E DIAGNÓSTICO</small>
      </div>
    </div>
  );
}
export function ClinicLayout({
  children,
  active = "dashboard",
  title = "Visão geral",
}: {
  children: ReactNode;
  active?: string;
  title?: string;
}) {
  const data = useClinic(),
    query = useQueryClient(),
    navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false),
    [mobile, setMobile] = useState(false),
    [help, setHelp] = useState(false),
    [notifications, setNotifications] = useState(false),
    [search, setSearch] = useState(""),
    [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
  }, []);
  useEffect(() => {
    if (data.demo) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        for (const key of ["clinic", "records", "metrics"])
          void query.invalidateQueries({ queryKey: [key] });
      }, 200);
    };
    const channel = supabase
      .channel(`clinic-finance-${data.userId}-${Math.random().toString(36).slice(2)}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "financial_transactions",
          filter: `transaction_date=eq.${new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" })}`,
        },
        refresh,
      )
      .subscribe();
    return () => {
      if (timer) clearTimeout(timer);
      void supabase.removeChannel(channel);
    };
  }, [data.demo, data.userId, query]);
  async function signOut() {
    await query.cancelQueries();
    query.clear();
    await supabase.auth.signOut();
    await navigate({ to: "/login", replace: true });
  }
  return (
    <div
      className={`clinic-app ${collapsed ? "sidebar-collapsed" : ""}`}
      data-testid={ready ? "clinic-ready" : "clinic-loading"}
    >
      <aside className={`sidebar ${mobile ? "mobile-open" : ""}`}>
        <Link to="/" className="brand-link">
          <Brand />
        </Link>
        <button
          className="mobile-close icon-button"
          aria-label="Fechar menu"
          onClick={() => setMobile(false)}
        >
          <X size={18} />
        </button>
        <div className="workspace">
          <span className="workspace-icon">
            <Activity size={18} />
          </span>
          <div>
            <strong>Unidade principal</strong>
            <small>Calazans Medicina e Diagnóstico</small>
          </div>
          <ChevronDown size={15} />
        </div>
        <nav>
          <Link to="/" className={`nav-link ${active === "dashboard" ? "selected" : ""}`}>
            <LayoutDashboard size={18} />
            <span>Visão geral</span>
            {active === "dashboard" && <span className="nav-dot" />}
          </Link>
          {nav.map((group) => (
            <div className="nav-group" key={group.heading}>
              <p>{group.heading}</p>
              {group.items
                .filter(([slug]) => allowed(slug, data.role))
                .map(([slug, label, Icon]) => (
                  <Link
                    key={slug}
                    to="/$module"
                    params={{ module: slug }}
                    onClick={() => setMobile(false)}
                    className={`nav-link ${active === slug ? "selected" : ""}`}
                  >
                    <Icon size={18} />
                    <span>{label}</span>
                    {slug === "resultados" && (
                      <small className="nav-count">
                        {data.rows.exam_results.filter((r) => r["status"] === "Em análise").length}
                      </small>
                    )}
                  </Link>
                ))}
            </div>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <Link to="/$module" params={{ module: "portal" }} className="nav-link">
            <ShieldCheck size={18} />
            <span>Portal do paciente</span>
            <ArrowUpRight size={15} />
          </Link>
          {data.role === "admin" && (
            <Link to="/$module" params={{ module: "usuarios" }} className="nav-link">
              <Settings2 size={18} />
              <span>Gestão de usuários</span>
            </Link>
          )}
          <button className="nav-link" onClick={() => setHelp(true)}>
            <CircleHelp size={18} />
            <span>Central de ajuda</span>
          </button>
          <div className="sidebar-footer">
            <span className="online-dot" />
            <span>Todos os sistemas operacionais</span>
          </div>
        </div>
      </aside>
      {mobile && (
        <button
          className="mobile-backdrop"
          aria-label="Fechar navegação"
          onClick={() => setMobile(false)}
        />
      )}
      <div className="main-wrapper">
        <header className="topbar">
          <div className="breadcrumb">
            <button
              className="icon-button desktop-toggle"
              aria-label="Recolher menu"
              onClick={() => setCollapsed(!collapsed)}
            >
              <PanelLeftClose size={19} />
            </button>
            <button
              className="icon-button mobile-toggle"
              aria-label="Abrir menu"
              onClick={() => setMobile(true)}
            >
              <Menu size={20} />
            </button>
            <span className="breadcrumb-clinic">Calazans Medicina e Diagnóstico</span>
            <span className="breadcrumb-slash">/</span>
            <strong>{title}</strong>
          </div>
          <div className="topbar-actions">
            <div className="global-search">
              <Search size={16} />
              <input
                aria-label="Buscar módulos"
                placeholder="Buscar no sistema..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <kbd>⌘ K</kbd>
              {search && (
                <div className="search-results">
                  {nav
                    .flatMap((g) => g.items)
                    .filter(
                      ([slug, label]) =>
                        allowed(slug, data.role) &&
                        label.toLowerCase().includes(search.toLowerCase()),
                    )
                    .map(([slug, label]) => (
                      <Link
                        key={slug}
                        to="/$module"
                        params={{ module: slug }}
                        onClick={() => setSearch("")}
                      >
                        {label}
                        <ArrowUpRight size={14} />
                      </Link>
                    ))}
                </div>
              )}
            </div>
            <button
              className="icon-button notification-button"
              aria-label="Notificações"
              onClick={() => setNotifications(true)}
            >
              <Bell size={19} />
              <i />
            </button>
            <span className="topbar-divider" />
            {data.demo ? (
              <Link to="/login" className="profile-button">
                <span className="avatar">EC</span>
                <div>
                  <strong>Equipe Calazans</strong>
                  <small>Visualização de demonstração</small>
                </div>
                <ChevronDown size={14} />
              </Link>
            ) : (
              <button
                className="profile-button"
                onClick={() => {
                  void signOut();
                }}
              >
                <span className="avatar">{data.name.slice(0, 2).toUpperCase()}</span>
                <div>
                  <strong>{data.name}</strong>
                  <small>{data.role} · Sair</small>
                </div>
                <ChevronDown size={14} />
              </button>
            )}
          </div>
        </header>
        <main className="main-content">
          {data.demo && (
            <div className="demo-notice">
              <span>
                <span className="online-dot" />
                Ambiente de demonstração{" "}
                <span className="demo-description">
                  · Explore com dados fictícios. Alterações não são salvas.
                </span>
              </span>
              <Link to="/login">
                Entrar na minha conta <ArrowUpRight size={13} />
              </Link>
            </div>
          )}
          {children}
          <footer className="page-footer">
            <span>© 2026 Calazans Medicina e Diagnóstico</span>
            <span>
              Feito para cuidar melhor.
              <HeartPulse size={13} />
            </span>
          </footer>
        </main>
      </div>
      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent>
          <DialogTitle>Como podemos ajudar?</DialogTitle>
          <DialogDescription>Conheça o seu espaço de gestão.</DialogDescription>
          <div className="help-content">
            <p>
              <strong>1. Organize o atendimento</strong>
              <br />
              Cadastre pacientes e médicos, configure os horários e agende as consultas.
            </p>
            <p>
              <strong>2. Cuide dos resultados</strong>
              <br />
              Envie laudos privados e libere-os para o paciente correto.
            </p>
            <p>
              <strong>3. Acompanhe sua equipe</strong>
              <br />
              Registre ponto, confira o banco de horas e aprove folgas e vales.
            </p>
            <p>
              Na demonstração todos os dados são fictícios. Para registros reais, entre na sua conta
              com acesso autorizado.
            </p>
          </div>
        </DialogContent>
      </Dialog>
      <Dialog open={notifications} onOpenChange={setNotifications}>
        <DialogContent>
          <DialogTitle>Notificações</DialogTitle>
          <DialogDescription>O que precisa da sua atenção.</DialogDescription>
          <p>
            {data.rows.salary_advances.filter((r) => r["status"] === "Pendente").length} vale(s)
            pendente(s) de aprovação.
          </p>
          <p>
            {data.rows.exam_results.filter((r) => r["status"] === "Em análise").length} resultado(s)
            em análise.
          </p>
          <Button asChild>
            <Link to="/$module" params={{ module: "vales" }}>
              Ver solicitações
            </Link>
          </Button>
        </DialogContent>
      </Dialog>
    </div>
  );
}
export function PageHeading({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  );
}
export function Status({ value }: { value: unknown }) {
  const v = String(value ?? "");
  return (
    <span
      className={`status ${["Disponível", "Confirmado", "Aprovado", "Concluído", "Ativo"].includes(v) ? "success" : ["Pendente", "Em análise", "Solicitado"].includes(v) ? "warning" : ["Entregue", "Em atendimento"].includes(v) ? "info" : v === "Recusado" ? "danger" : ""}`}
    >
      <i />
      {v}
    </span>
  );
}
export function Person({ name, sub }: { name: unknown; sub?: unknown }) {
  return (
    <div className="person">
      <span className="person-avatar">
        {String(name ?? "")
          .split(" ")
          .filter(Boolean)
          .slice(0, 2)
          .map((v) => v[0])
          .join("")}
      </span>
      <div>
        <strong>{String(name ?? "—")}</strong>
        {Boolean(sub) && <small>{String(sub)}</small>}
      </div>
    </div>
  );
}
export function resolveName(data: ClinicData, table: TableName, id: unknown) {
  return data.rows[table].find((r) => r.id === id)?.["full_name"] ?? "Não vinculado";
}
type TableName = "patients" | "doctors" | "employees";
