import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  ArrowUpRight,
  Bell,
  BookOpenText,
  CalendarDays,
  ChevronDown,
  CircleHelp,
  ClipboardCheck,
  ClipboardList,
  Clock3,
  FileHeart,
  FilePenLine,
  HandCoins,
  HeartPulse,
  KeyRound,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Pill,
  Search,
  Settings2,
  ShieldCheck,
  Stethoscope,
  Users,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { getModuleRecords, signOut as apiSignOut } from "@/lib/api";
import { modules, today } from "@/lib/clinic";
import { canAccessModule, getRoleLabel, hasCapability } from "@/lib/permissions";
import { dashboardQuery, STATIC_CATALOG_STALE_TIME, useClinic } from "@/lib/clinic-query";
import { medicationsService } from "@/services/medicationsService";
import { protocolsService } from "@/services/protocolsService";
import { queueService } from "@/services/queueService";
import { reviewsService } from "@/services/reviewsService";
import { clinicalDocumentsService } from "@/services/clinicalDocumentsService";
import { cn } from "@/lib/utils";
import { Brand } from "@/components/Brand/Brand";
import { Button } from "@/components/Button/Button";
import { PinConfirmDialog } from "@/components/PinConfirmDialog/PinConfirmDialog";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/Dialog/Dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/DropdownMenu/DropdownMenu";
import styles from "./ClinicLayout.module.scss";

type DirectPath =
  | "/"
  | "/queue"
  | "/visits"
  | "/clinical-documents"
  | "/protocols"
  | "/reviews"
  | "/medications";

type NavItem = {
  slug: string;
  label: string;
  icon: LucideIcon;
  matches?: readonly string[];
  toHome?: boolean;
  directTo?: DirectPath;
};

const navGroups: ReadonlyArray<{ heading: string; items: ReadonlyArray<NavItem> }> = [
  {
    heading: "Principal",
    items: [
      { slug: "dashboard", label: "Dashboard", icon: LayoutDashboard, toHome: true },
      { slug: "agenda", label: "Agenda", icon: CalendarDays },
      { slug: "pacientes", label: "Pacientes", icon: Users },
      { slug: "resultados", label: "Exames", icon: FileHeart },
      { slug: "medicos", label: "Médicos", icon: Stethoscope, matches: ["medicos", "horarios"] },
    ],
  },
  {
    heading: "Clínico",
    items: [
      {
        slug: "queue",
        label: "Fila de Atendimento",
        icon: ListOrdered,
        directTo: "/queue",
      },
      {
        slug: "visits",
        label: "Prontuários",
        icon: ClipboardList,
        directTo: "/visits",
      },
      {
        slug: "clinical-documents",
        label: "Receituário e Docs",
        icon: FilePenLine,
        directTo: "/clinical-documents",
      },
      {
        slug: "protocols",
        label: "Protocolos",
        icon: BookOpenText,
        directTo: "/protocols",
      },
      {
        slug: "reviews",
        label: "Revisões e Correções",
        icon: ClipboardCheck,
        directTo: "/reviews",
      },
      {
        slug: "medications",
        label: "Medicamentos/Materiais",
        icon: Pill,
        directTo: "/medications",
      },
    ],
  },
  {
    heading: "Financeiro",
    items: [
      {
        slug: "financeiro",
        label: "Caixa e Financeiro",
        icon: Wallet,
        matches: ["financeiro", "caixa", "procedimentos"],
      },
      { slug: "vales", label: "Vales", icon: HandCoins },
    ],
  },
  {
    heading: "Equipe",
    items: [
      { slug: "funcionarios", label: "Funcionários", icon: Users },
      {
        slug: "ponto",
        label: "Ponto, Horas e Folgas",
        icon: Clock3,
        matches: ["ponto", "horas", "folgas"],
      },
    ],
  },
];

const searchableModules: ReadonlyArray<{
  slug: string;
  label: string;
  directTo?: DirectPath;
}> = [
  { slug: "agenda", label: "Agenda médica" },
  { slug: "pacientes", label: "Pacientes" },
  { slug: "resultados", label: "Resultados de exames" },
  { slug: "medicos", label: "Médicos" },
  { slug: "horarios", label: "Horários dos médicos" },
  { slug: "queue", label: "Fila de Atendimento", directTo: "/queue" },
  { slug: "visits", label: "Prontuários", directTo: "/visits" },
  { slug: "clinical-documents", label: "Receituário e Docs", directTo: "/clinical-documents" },
  { slug: "protocols", label: "Protocolos Clínicos", directTo: "/protocols" },
  { slug: "reviews", label: "Revisões e Correções", directTo: "/reviews" },
  { slug: "medications", label: "Medicamentos/Materiais", directTo: "/medications" },
  { slug: "financeiro", label: "Lançamentos do dia" },
  { slug: "caixa", label: "Fechamento de caixa" },
  { slug: "procedimentos", label: "Catálogo de exames" },
  { slug: "vales", label: "Vales e adiantamentos" },
  { slug: "funcionarios", label: "Funcionários" },
  { slug: "ponto", label: "Registro de ponto" },
  { slug: "horas", label: "Banco de horas" },
  { slug: "folgas", label: "Escala de folgas" },
  { slug: "portal", label: "Portal do paciente" },
  { slug: "usuarios", label: "Gestão de usuários" },
];

export function ClinicLayout({
  children,
  active = "dashboard",
  title = "Dashboard",
}: {
  children: ReactNode;
  active?: string;
  title?: string;
}) {
  const data = useClinic();
  const query = useQueryClient();
  const navigate = useNavigate();

  const [collapsed, setCollapsed] = useState(false);
  const [mobile, setMobile] = useState(false);
  const [help, setHelp] = useState(false);
  const [notifications, setNotifications] = useState(false);
  const [pinDialogOpen, setPinDialogOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [ready, setReady] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setReady(true);
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
      if (e.key === "Escape") {
        setSearch("");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  async function handleSignOut() {
    await query.cancelQueries();
    query.clear();
    await apiSignOut();
    await navigate({ to: "/login", replace: true });
  }

  const cachedDash = useQuery({
    ...dashboardQuery(today()),
    enabled: false,
  }).data;

  const prefetchNavModule = useCallback(
    (slug: string) => {
      if (data.demo || !canAccessModule(slug, data.role)) return;

      const d = today();
      if (slug === "dashboard") {
        void query.prefetchQuery(dashboardQuery(d));
        return;
      }
      if (slug === "queue") {
        void query.prefetchQuery({
          queryKey: ["clinical-queue"],
          queryFn: () => queueService.list(),
          staleTime: 20_000,
        });
        return;
      }
      if (slug === "protocols") {
        void query.prefetchQuery({
          queryKey: ["clinical-protocols"],
          queryFn: () => protocolsService.list(),
          staleTime: STATIC_CATALOG_STALE_TIME,
        });
        return;
      }
      if (slug === "reviews") {
        void query.prefetchQuery({
          queryKey: ["clinical-reviews"],
          queryFn: () => reviewsService.listReviews(),
        });
        return;
      }
      if (slug === "clinical-documents") {
        void query.prefetchQuery({
          queryKey: ["clinical-documents", data.role, data.userId],
          queryFn: () => clinicalDocumentsService.list(),
        });
        return;
      }
      if (slug === "medications") {
        void query.prefetchQuery({
          queryKey: ["medications", "summary", { is_internal_use: "all" }],
          queryFn: () => medicationsService.getMedicationSummary(),
        });
        void query.prefetchQuery({
          queryKey: [
            "medications",
            "list",
            { q: "", stock_status: "todos", is_internal_use: "all", page: 1 },
          ],
          queryFn: () =>
            medicationsService.getMedications({
              q: "",
              stock_status: "todos",
              page: 1,
              per_page: 25,
            }),
        });
        return;
      }

      const mod = modules.find((m) => m.slug === slug);
      if (!mod) return;

      const date = ["financeiro", "caixa", "agenda"].includes(slug) ? d : "";
      const month = ["ponto", "horas", "folgas", "vales"].includes(slug) ? d.slice(0, 7) : "";
      const isStatic = ["exam_catalog", "doctors", "doctor_schedules"].includes(mod.table);

      void query.prefetchQuery({
        queryKey: ["records", mod.table, { date, month, page: 1 }],
        ...(isStatic ? { staleTime: STATIC_CATALOG_STALE_TIME } : {}),
        queryFn: () =>
          getModuleRecords({
            table: mod.table,
            page: 1,
            q: "",
            date,
            month,
            status: "",
            category: "",
            payment: "",
            employee: "",
            size: 25,
          }),
      });
    },
    [data.demo, data.role, data.userId, query],
  );

  const pendingExamsCount =
    cachedDash?.exams_pending_count ??
    data.rows.exam_results.filter((r) => r["status"] === "Em análise").length;
  const pendingAdvancesCount =
    cachedDash?.monthly_advances?.pending_count ??
    data.rows.salary_advances.filter((r) => r["status"] === "Pendente").length;
  const totalAlerts = pendingExamsCount + pendingAdvancesCount;

  const visibleNavGroups = useMemo(
    () =>
      navGroups
        .map((group) => ({
          ...group,
          items: group.items.filter((item) => canAccessModule(item.slug, data.role)),
        }))
        .filter((group) => group.items.length > 0),
    [data.role],
  );

  const filteredSearchModules = useMemo(() => {
    if (!search) return [];
    const needle = search.toLowerCase();
    return searchableModules.filter(
      (item) => canAccessModule(item.slug, data.role) && item.label.toLowerCase().includes(needle),
    );
  }, [search, data.role]);

  const isPatientPortalView = data.role === "paciente" || active === "portal";

  if (isPatientPortalView) {
    return (
      <div
        className={styles.portalShell}
        data-testid={ready ? "clinic-ready" : "clinic-loading"}
      >
        <header className={styles.portalHeader}>
          <div className={styles.portalHeaderInner}>
            <Link to="/">
              <Brand />
            </Link>
            <div className={styles.portalActions}>
              {data.role !== "paciente" && (
                <Button variant="outline" size="sm" asChild>
                  <Link to="/">
                    <ArrowLeft className="h-4 w-4" />
                    Voltar ao painel
                  </Link>
                </Button>
              )}
              {data.demo ? (
                <Button size="sm" asChild>
                  <Link to="/login">Entrar</Link>
                </Button>
              ) : (
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <button type="button" className={styles.profileBtn}>
                      <span className={styles.avatar}>
                        {data.name.slice(0, 2).toUpperCase()}
                      </span>
                      <span className={styles.profileName}>{data.name}</span>
                      <ChevronDown className="h-3.5 w-3.5 text-slate-400" />
                    </button>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="end">
                    <DropdownMenuLabel>Portal do Paciente</DropdownMenuLabel>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      onClick={() => {
                        void handleSignOut();
                      }}
                      className={styles.logoutItem}
                    >
                      <LogOut className="h-3.5 w-3.5" />
                      Sair da conta
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              )}
            </div>
          </div>
        </header>

        <main className={styles.portalMain}>{children}</main>

        <footer className={styles.portalFooter}>
          <div className={styles.portalFooterInner}>
            <span>© 2026 Calazans Medicina e Diagnóstico</span>
            <span className={styles.footerTagline}>
              Cuidado seguro e acessível
              <HeartPulse className={styles.goldIcon} />
            </span>
          </div>
        </footer>
      </div>
    );
  }

  return (
    <div className={styles.appShell} data-testid={ready ? "clinic-ready" : "clinic-loading"}>
      <aside
        className={cn(
          styles.sidebar,
          collapsed && styles.sidebarCollapsed,
          mobile && styles.sidebarMobileOpen,
        )}
      >
        <div className={styles.sidebarHeader}>
          <Link to="/" onClick={() => setMobile(false)}>
            <Brand collapsed={collapsed} />
          </Link>
          <button
            type="button"
            className={styles.mobileCloseBtn}
            aria-label="Fechar menu"
            onClick={() => setMobile(false)}
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <nav className={styles.nav}>
          {visibleNavGroups.map((group) => (
            <div key={group.heading} className={styles.navGroup}>
              {!collapsed && <p className={styles.navGroupHeading}>{group.heading}</p>}
              {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = item.matches
                    ? item.matches.includes(active)
                    : active === item.slug;

                  const content = (
                    <>
                      <Icon className={cn(styles.navIcon, isActive && styles.navIconActive)} />
                      {!collapsed && <span className={styles.navLabel}>{item.label}</span>}
                      {!collapsed && item.slug === "resultados" && pendingExamsCount > 0 && (
                        <span className={styles.navBadge}>{pendingExamsCount}</span>
                      )}
                      {!collapsed && item.slug === "vales" && pendingAdvancesCount > 0 && (
                        <span className={styles.navBadge}>{pendingAdvancesCount}</span>
                      )}
                    </>
                  );

                  const itemClasses = cn(
                    styles.navItem,
                    collapsed && styles.navItemCollapsed,
                    isActive && styles.navItemActive,
                  );

                  if (item.toHome) {
                    return (
                      <Link
                        key={item.slug}
                        to="/"
                        title={collapsed ? item.label : undefined}
                        onMouseEnter={() => prefetchNavModule(item.slug)}
                        onFocus={() => prefetchNavModule(item.slug)}
                        onClick={() => setMobile(false)}
                        className={itemClasses}
                      >
                        {content}
                      </Link>
                    );
                  }

                  if (item.directTo) {
                    return (
                      <Link
                        key={item.slug}
                        to={item.directTo}
                        title={collapsed ? item.label : undefined}
                        onMouseEnter={() => prefetchNavModule(item.slug)}
                        onFocus={() => prefetchNavModule(item.slug)}
                        onClick={() => setMobile(false)}
                        className={itemClasses}
                      >
                        {content}
                      </Link>
                    );
                  }

                  return (
                    <Link
                      key={item.slug}
                      to="/$module"
                      params={{ module: item.slug }}
                      title={collapsed ? item.label : undefined}
                      onMouseEnter={() => prefetchNavModule(item.slug)}
                      onFocus={() => prefetchNavModule(item.slug)}
                      onClick={() => setMobile(false)}
                      className={itemClasses}
                    >
                      {content}
                    </Link>
                  );
              })}
            </div>
          ))}
        </nav>

        <div className={styles.sidebarFooter}>
          {hasCapability(data.role, "canPreviewPatientPortal") && (
            <Link
              to="/$module"
              params={{ module: "portal" }}
              title={collapsed ? "Portal do paciente" : undefined}
              onClick={() => setMobile(false)}
              className={cn(styles.navItem, collapsed && styles.navItemCollapsed)}
            >
              <ShieldCheck className={styles.navIcon} />
              {!collapsed && (
                <>
                  <span className={styles.navLabel}>Portal do paciente</span>
                  <ArrowUpRight className="ml-auto h-3.5 w-3.5 text-slate-400" />
                </>
              )}
            </Link>
          )}

          {hasCapability(data.role, "canManageUsers") && (
            <Link
              to="/$module"
              params={{ module: "usuarios" }}
              title={collapsed ? "Gestão de usuários" : undefined}
              onClick={() => setMobile(false)}
              className={cn(
                styles.navItem,
                collapsed && styles.navItemCollapsed,
                active === "usuarios" && styles.navItemActive,
              )}
            >
              <Settings2 className={styles.navIcon} />
              {!collapsed && <span className={styles.navLabel}>Gestão de usuários</span>}
            </Link>
          )}

          <button
            type="button"
            title={collapsed ? "Central de ajuda" : undefined}
            onClick={() => setHelp(true)}
            className={cn(styles.navItem, collapsed && styles.navItemCollapsed)}
          >
            <CircleHelp className={styles.navIcon} />
            {!collapsed && <span className={styles.navLabel}>Central de ajuda</span>}
          </button>
        </div>
      </aside>

      {mobile && (
        <button
          type="button"
          className={styles.mobileBackdrop}
          aria-label="Fechar navegação"
          onClick={() => setMobile(false)}
        />
      )}

      <div className={cn(styles.mainColumn, collapsed && styles.mainColumnCollapsed)}>
        <header className={styles.topbar}>
          <div className={styles.topbarLeft}>
            <button
              type="button"
              className={styles.desktopToggle}
              aria-label={collapsed ? "Expandir menu" : "Recolher menu"}
              onClick={() => setCollapsed(!collapsed)}
            >
              {collapsed ? (
                <PanelLeftOpen className="h-4 w-4" />
              ) : (
                <PanelLeftClose className="h-4 w-4" />
              )}
            </button>
            <button
              type="button"
              className={styles.mobileToggle}
              aria-label="Abrir menu"
              onClick={() => setMobile(true)}
            >
              <Menu className="h-5 w-5" />
            </button>
            <div className={styles.breadcrumb}>
              <span className={styles.breadcrumbMuted}>Calazans Medicina e Diagnóstico</span>
              <span className={styles.breadcrumbMuted}>/</span>
              <span className={styles.breadcrumbCurrent}>{title}</span>
            </div>
          </div>

          <div className={styles.topbarRight}>
            <div className={styles.searchWrap}>
              <div className={styles.searchBox}>
                <Search className="h-3.5 w-3.5" />
                <input
                  ref={searchInputRef}
                  aria-label="Buscar módulos"
                  placeholder="Ir para módulo..."
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  className={styles.searchInput}
                />
                <kbd className={styles.kbd}>⌘K</kbd>
              </div>
              {search && (
                <div className={styles.searchDropdown}>
                  {filteredSearchModules.map((item) =>
                      item.directTo ? (
                        <Link
                          key={item.slug}
                          to={item.directTo}
                          onClick={() => setSearch("")}
                          className={styles.searchResultLink}
                        >
                          {item.label}
                          <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
                        </Link>
                      ) : (
                        <Link
                          key={item.slug}
                          to="/$module"
                          params={{ module: item.slug }}
                          onClick={() => setSearch("")}
                          className={styles.searchResultLink}
                        >
                          {item.label}
                          <ArrowUpRight className="h-3.5 w-3.5 text-slate-400" />
                        </Link>
                      ),
                    )}
                </div>
              )}
            </div>

            <button
              type="button"
              className={styles.iconBtn}
              aria-label="PIN rápido"
              title="PIN rápido da recepção"
              onClick={() => setPinDialogOpen(true)}
            >
              <KeyRound className="h-4 w-4" />
            </button>

            <button
              type="button"
              className={styles.iconBtn}
              aria-label="Notificações"
              onClick={() => setNotifications(true)}
            >
              <Bell className="h-4 w-4" />
              {totalAlerts > 0 && <span className={styles.alertDot} />}
            </button>

            <span className={styles.divider} />

            {data.demo ? (
              <Link to="/login" className={styles.profileBtn}>
                <span className={styles.avatar}>EC</span>
                <div className={styles.profileMeta}>
                  <strong className={styles.profileName}>Equipe Calazans</strong>
                  <small className={styles.profileRole}>Entrar na conta</small>
                </div>
              </Link>
            ) : (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <button type="button" className={styles.profileBtn}>
                    <span className={styles.avatar}>{data.name.slice(0, 2).toUpperCase()}</span>
                    <div className={styles.profileMeta}>
                      <strong className={styles.profileName}>{data.name}</strong>
                      <small className={styles.profileRole}>{getRoleLabel(data.role)}</small>
                    </div>
                    <ChevronDown className="hidden h-3.5 w-3.5 text-slate-400 sm:block" />
                  </button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onClick={() => setPinDialogOpen(true)}>
                    <KeyRound className="h-3.5 w-3.5" />
                    Configurar PIN rápido
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    onClick={() => {
                      void handleSignOut();
                    }}
                    className={styles.logoutItem}
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    Sair da conta
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </div>
        </header>

        <main className={styles.mainContent}>{children}</main>

        <footer className={styles.footer}>
          <span>© 2026 Calazans Medicina e Diagnóstico</span>
          <span className={styles.footerTagline}>
            Feito para cuidar melhor
            <HeartPulse className={styles.goldIcon} />
          </span>
        </footer>
      </div>

      <Dialog open={help} onOpenChange={setHelp}>
        <DialogContent>
          <DialogTitle>Central de ajuda</DialogTitle>
          <DialogDescription>Atalhos rápidos para o dia a dia da clínica.</DialogDescription>
          <div className={styles.helpList}>
            <div className={styles.helpCard}>
              <strong className={styles.helpTitle}>1. Atendimento e Exames</strong>
              <p className={styles.helpText}>
                Gerencie agenda, cadastre pacientes e libere laudos com acesso privado ao paciente.
              </p>
            </div>
            <div className={styles.helpCard}>
              <strong className={styles.helpTitle}>2. Financeiro e Caixa</strong>
              <p className={styles.helpText}>
                Os valores são calculados automaticamente pelo catálogo e conferidos no fechamento
                diário.
              </p>
            </div>
            <div className={styles.helpCard}>
              <strong className={styles.helpTitle}>3. Ponto, Horas e Folgas</strong>
              <p className={styles.helpText}>
                Dias com ultrassom protegem automaticamente a cobertura mínima da recepção.
              </p>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={notifications} onOpenChange={setNotifications}>
        <DialogContent>
          <DialogTitle>Pendências do dia</DialogTitle>
          <DialogDescription>Itens que aguardam ação da equipe.</DialogDescription>
          <div className={styles.helpList}>
            <div className={styles.notifCard}>
              <div>
                <p className={styles.notifTitle}>Vales pendentes</p>
                <p className={styles.notifSub}>
                  {pendingAdvancesCount} solicitação(ões) aguardando aprovação
                </p>
              </div>
              <Button size="sm" variant="outline" asChild onClick={() => setNotifications(false)}>
                <Link to="/$module" params={{ module: "vales" }}>
                  Abrir
                </Link>
              </Button>
            </div>
            <div className={styles.notifCard}>
              <div>
                <p className={styles.notifTitle}>Exames em análise</p>
                <p className={styles.notifSub}>
                  {pendingExamsCount} resultado(s) aguardando liberação
                </p>
              </div>
              <Button size="sm" variant="outline" asChild onClick={() => setNotifications(false)}>
                <Link to="/$module" params={{ module: "resultados" }}>
                  Abrir
                </Link>
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>

      <PinConfirmDialog
        open={pinDialogOpen}
        onOpenChange={setPinDialogOpen}
        mode="setup"
      />
    </div>
  );
}
