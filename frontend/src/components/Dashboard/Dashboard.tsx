import { lazy, Suspense, useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  ChevronRight,
  Clock3,
  CreditCard,
  FileCheck2,
  FileHeart,
  Plus,
  ScanLine,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/Button/Button";
import { Tabs, TabsList, TabsTrigger } from "@/components/Tabs/Tabs";
import { Person } from "@/components/Person/Person";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton/LoadingSkeleton";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { StatusBadge } from "@/components/StatusBadge/StatusBadge";
import { dashboardQuery, resolveName, useClinic } from "@/lib/clinic-query";
import { hours, leaveCoverage, money, today, totals } from "@/lib/clinic";
import { formatDateBr } from "@/lib/date";
import styles from "./Dashboard.module.scss";

const RecordForm = lazy(() =>
  import("@/components/RecordForm/RecordForm").then((m) => ({ default: m.RecordForm })),
);

export function Dashboard() {
  const data = useClinic();
  const [form, setForm] = useState<string | null>(null);
  const [period, setPeriod] = useState<"semana" | "mes">("semana");

  const d = today();
  const dashQuery = useQuery({
    ...dashboardQuery(d),
    enabled: !data.demo,
  });

  const dash = dashQuery.data;

  const finance = useMemo(
    () =>
      dash
        ? dash.finance_series.map((s) => ({
            id: `${s.transaction_date}-${s.financial_category}-${s.payment_method}`,
            transaction_date: s.transaction_date,
            financial_category: s.financial_category,
            payment_method: s.payment_method,
            amount: s.amount,
          }))
        : (data.metrics?.finance ?? data.rows.financial_transactions),
    [dash, data.metrics?.finance, data.rows.financial_transactions],
  );

  const daily = useMemo(
    () => finance.filter((r) => r["transaction_date"] === d),
    [finance, d],
  );

  const sum = useMemo(() => {
    if (dash?.daily_revenue) {
      return {
        all: dash.daily_revenue.total,
        cash: dash.daily_revenue.cash,
        card: dash.daily_revenue.card,
      };
    }
    return totals(daily);
  }, [dash, daily]);

  const exams = dash ? dash.recent_exams : data.rows.exam_results;
  const appointments = useMemo(
    () =>
      dash
        ? dash.today_appointments
        : data.rows.appointments.filter((r) => r["scheduled_date"] === d),
    [dash, data.rows.appointments, d],
  );

  const chart = useMemo(() => {
    return Array.from({ length: period === "semana" ? 7 : new Date().getDate() }, (_, i) => {
      const date = new Date(d + "T12:00:00");
      date.setDate(period === "semana" ? date.getDate() - (6 - i) : i + 1);
      const key = date.toLocaleDateString("en-CA");
      return {
        ...totals(finance.filter((r) => r["transaction_date"] === key)),
        label: date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
      };
    });
  }, [finance, period, d]);

  const max = useMemo(() => Math.max(...chart.flatMap((v) => [v.cash, v.card]), 1), [chart]);
  const periodSum = useMemo(() => chart.reduce((a, b) => a + b.all, 0), [chart]);

  const balances = useMemo(
    () =>
      dash
        ? dash.overtime_balances.map((b) => ({
            id: b.employee_id,
            full_name: b.full_name,
            minutes: b.minutes,
          }))
        : (data.metrics?.balances ??
          data.rows.employees.map((e) => ({
            id: e.id,
            full_name: e["full_name"] ?? "",
            minutes:
              data.rows.time_entries
                .filter((t) => t["employee_id"] === e.id)
                .reduce((n, t) => n + Number(t["overtime_minutes"]), 0) -
              data.rows.employee_days_off
                .filter((t) => t["employee_id"] === e.id && t["status"] === "Aprovado")
                .reduce((n, t) => n + Number(t["hours_deducted"]) * 60, 0),
          }))),
    [dash, data.metrics?.balances, data.rows.employees, data.rows.time_entries, data.rows.employee_days_off],
  );

  if (!data.demo && dashQuery.isPending) {
    return <LoadingSkeleton variant="dashboard" />;
  }

  const coverage =
    dash?.next_ultrasound_coverage ??
    data.metrics?.coverage ?? { day: d, ...leaveCoverage(data.rows, d) };

  const releasedToday =
    dash?.exams_released_today ??
    exams.filter(
      (r) =>
        String(r["released_at"] ?? r["exam_date"]).slice(0, 10) === d &&
        ["Entregue", "Disponível"].includes(String(r["status"])),
    ).length;

  const appointmentsTotal = dash?.appointments_today?.total ?? appointments.length;
  const confirmedCount =
    dash?.appointments_today?.confirmed ??
    appointments.filter((r) => r["status"] === "Confirmado").length;
  const requestedCount =
    dash?.appointments_today?.requested ??
    appointments.filter((r) => r["status"] === "Solicitado").length;

  const openCount =
    dash?.team?.open_time_entries_today ??
    data.rows.time_entries.filter((r) => r["entry_date"] === d && !r["clock_out"] && r["clock_in"])
      .length;
  const activeEmployeesCount =
    dash?.team?.active_employees ?? data.rows.employees.filter((r) => r["active"]).length;

  const receiptsCount = dash?.daily_revenue?.receipts_count ?? daily.length;

  const pendingAdvancesTotal =
    dash?.monthly_advances?.total_pending ??
    (data.metrics?.advances ?? data.rows.salary_advances)
      .filter((r) => r["status"] === "Pendente")
      .reduce((n, r) => n + Number(r["amount"]), 0);
  const pendingAdvancesCount =
    dash?.monthly_advances?.pending_count ??
    data.rows.salary_advances.filter((r) => r["status"] === "Pendente").length;

  const formattedDate = new Date().toLocaleDateString("pt-BR", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });

  const isUltrasoundAlert = coverage.ultrasound && !coverage.available;

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className={styles.container}
    >
      <PageHeader
        title="Dashboard"
        subtitle={`Resumo operacional de ${formattedDate}`}
        action={
          <Button onClick={() => setForm("agenda")}>
            <Plus className="h-4 w-4" />
            Novo agendamento
          </Button>
        }
      />

      <div className={styles.kpiGrid}>
        <div className={cn(styles.kpiCard, styles.kpiCardPrimary)}>
          <div className={styles.kpiTop}>
            <span className={styles.kpiLabel}>Faturamento do dia</span>
            <span className={cn(styles.kpiIcon, styles.iconPrimary)}>
              <Wallet className="h-4 w-4" />
            </span>
          </div>
          <p className={styles.kpiValue}>{money(sum.all)}</p>
          <div className={cn(styles.kpiFooter, styles.kpiSplit)}>
            <span>
              Dinheiro <strong>{money(sum.cash)}</strong>
            </span>
            <span>·</span>
            <span>
              Cartão <strong>{money(sum.card)}</strong>
            </span>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiTop}>
            <span className={styles.kpiLabel}>Exames liberados</span>
            <span className={cn(styles.kpiIcon, styles.iconSky)}>
              <FileCheck2 className="h-4 w-4" />
            </span>
          </div>
          <p className={styles.kpiValue}>{releasedToday}</p>
          <div className={styles.kpiFooter}>
            <span>Liberados hoje</span>
            <Link to="/$module" params={{ module: "resultados" }} className={styles.kpiLink}>
              Ver exames
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiTop}>
            <span className={styles.kpiLabel}>Atendimentos hoje</span>
            <span className={cn(styles.kpiIcon, styles.iconViolet)}>
              <CalendarDays className="h-4 w-4" />
            </span>
          </div>
          <p className={styles.kpiValue}>{appointmentsTotal}</p>
          <div className={styles.kpiFooter}>
            <span>
              {confirmedCount} confirmados · {requestedCount} pendentes
            </span>
            <Link
              to="/$module"
              params={{ module: "agenda" }}
              className={styles.kpiLink}
              aria-label="Abrir agenda"
            >
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>

        <div className={styles.kpiCard}>
          <div className={styles.kpiTop}>
            <span className={styles.kpiLabel}>Equipe em expediente</span>
            <span className={cn(styles.kpiIcon, styles.iconAmber)}>
              <Users className="h-4 w-4" />
            </span>
          </div>
          <p className={styles.kpiValue}>
            {openCount}
            <span className={styles.kpiSuffix}>/ {activeEmployeesCount} ativos</span>
          </p>
          <div className={styles.kpiFooter}>
            <span className={styles.positiveText}>Ponto em dia</span>
            <Link to="/$module" params={{ module: "ponto" }} className={styles.kpiLink}>
              Ver ponto
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </div>

      <div className={styles.mainGrid}>
        <section className={cn(styles.panel, styles.spanTwo)}>
          <div className={styles.panelHeader}>
            <div>
              <h2 className={styles.panelTitle}>Movimento financeiro</h2>
              <p className={styles.panelSub}>
                Total no período: <strong>{money(periodSum)}</strong>
              </p>
            </div>
            <div className={styles.legendRow}>
              <div className={styles.legendItems}>
                <span className={styles.legendItem}>
                  <i className={styles.swatchCash} />
                  Dinheiro
                </span>
                <span className={styles.legendItem}>
                  <i className={styles.swatchCard} />
                  Cartão
                </span>
              </div>
              <Tabs value={period} onValueChange={(v) => setPeriod(v as "semana" | "mes")}>
                <TabsList>
                  <TabsTrigger value="semana">Semana</TabsTrigger>
                  <TabsTrigger value="mes">Mês</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>
          </div>

          <div className={styles.chartBody}>
            <div className={styles.chartAxis}>
              {[1, 0.5, 0].map((v) => (
                <span key={v}>{money(max * v)}</span>
              ))}
            </div>
            <div className={styles.chartPlot}>
              <div className={styles.gridLines}>
                <span className={styles.gridLine} />
                <span className={styles.gridLine} />
                <span className={styles.gridLineBase} />
              </div>
              {chart.map((v, i) => (
                <div
                  key={i}
                  title={`${v.label} · Total ${money(v.all)} (Dinheiro ${money(v.cash)} | Cartão ${money(v.card)})`}
                  className={styles.barColumn}
                >
                  <div className={styles.barPair}>
                    <div
                      className={styles.barCash}
                      style={{ height: `${Math.max(3, (v.cash / max) * 95)}%` }}
                    />
                    <div
                      className={styles.barCard}
                      style={{ height: `${Math.max(3, (v.card / max) * 95)}%` }}
                    />
                  </div>
                  <span className={styles.barLabel}>
                    {period === "semana" || i % 4 === 0 ? v.label : ""}
                  </span>
                </div>
              ))}
            </div>
          </div>

          <div className={styles.panelFooter}>
            <span>{receiptsCount} recebimento(s) registrados hoje</span>
            <Link to="/$module" params={{ module: "financeiro" }} className={styles.kpiLink}>
              Abrir financeiro
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2 className={styles.panelTitle}>Ações rápidas</h2>
              <p className={styles.panelSub}>Atalhos frequentes da recepção</p>
            </div>
          </div>
          <div className={styles.quickList}>
            {[
              {
                icon: UserPlus,
                label: "Cadastrar paciente",
                sub: "Novo cadastro com CPF",
                slug: "pacientes",
              },
              {
                icon: FileHeart,
                label: "Enviar resultado",
                sub: "Anexar laudo em PDF ou imagem",
                slug: "resultados",
              },
              {
                icon: Wallet,
                label: "Lançar recebimento",
                sub: "Dinheiro ou cartão pelo catálogo",
                slug: "financeiro",
              },
              {
                icon: Clock3,
                label: "Registrar meu ponto",
                sub: "Entrada, almoço ou saída",
                slug: "punch",
              },
            ].map(({ icon: Icon, label, sub, slug }) => (
              <button
                key={slug}
                type="button"
                onClick={() => setForm(slug)}
                className={styles.quickBtn}
              >
                <span className={styles.quickIcon}>
                  <Icon className="h-4 w-4" />
                </span>
                <div className={styles.quickMeta}>
                  <strong className={styles.quickTitle}>{label}</strong>
                  <small className={styles.quickSub}>{sub}</small>
                </div>
                <ChevronRight className="h-4 w-4 text-slate-300" />
              </button>
            ))}
          </div>
        </section>

        <section className={cn(styles.panel, styles.spanTwo)}>
          <div className={styles.panelHeader}>
            <div>
              <h2 className={styles.panelTitle}>Últimos resultados</h2>
              <p className={styles.panelSub}>{exams.length} laudos cadastrados</p>
            </div>
            <Link to="/$module" params={{ module: "resultados" }} className={styles.kpiLink}>
              Ver todos
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          {exams.length === 0 ? (
            <EmptyState
              icon={FileHeart}
              title="Nenhum resultado enviado"
              description="Envie o primeiro laudo para disponibilizá-lo ao paciente."
              action={
                <Button size="sm" onClick={() => setForm("resultados")}>
                  <Plus className="h-4 w-4" />
                  Enviar resultado
                </Button>
              }
            />
          ) : (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th className={styles.th}>Paciente</th>
                    <th className={styles.th}>Exame</th>
                    <th className={styles.th}>Status</th>
                    <th className={styles.th} />
                  </tr>
                </thead>
                <tbody>
                  {exams.slice(0, 5).map((r) => (
                    <tr key={r.id} className={styles.tableRow}>
                      <td className={styles.td}>
                        <Person
                          name={String(
                            r["patient_name"] ?? resolveName(data, "patients", r["patient_id"]),
                          )}
                        />
                      </td>
                      <td className={styles.td}>
                        <strong className={styles.examTitle}>{String(r["title"])}</strong>
                        <small className={styles.examCategory}>{String(r["category"])}</small>
                      </td>
                      <td className={styles.td}>
                        <StatusBadge value={r["status"]} />
                      </td>
                      <td className={styles.td}>
                        <Button size="icon-sm" variant="ghost" asChild>
                          <Link
                            to="/$module"
                            params={{ module: "resultados" }}
                            aria-label={`Ver ${String(r["title"])}`}
                          >
                            <ChevronRight className="h-4 w-4 text-slate-400" />
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className={styles.panel}>
          <div className={styles.panelHeader}>
            <div>
              <h2 className={styles.panelTitle}>Agenda de hoje</h2>
              <p className={styles.panelSub}>Próximos atendimentos</p>
            </div>
            <StatusBadge value="Hoje" tone="neutral" />
          </div>
          {appointments.length === 0 ? (
            <EmptyState
              icon={CalendarDays}
              title="Agenda livre hoje"
              description="Nenhum atendimento marcado para o restante do dia."
            />
          ) : (
            <div className={styles.agendaList}>
              {appointments.slice(0, 4).map((r) => (
                <div key={r.id} className={styles.agendaItem}>
                  <div className={styles.agendaTime}>{String(r["scheduled_time"]).slice(0, 5)}</div>
                  <div className={styles.agendaInfo}>
                    <strong className={styles.quickTitle}>
                      {String(r["patient_name"] ?? resolveName(data, "patients", r["patient_id"]))}
                    </strong>
                    <small className={styles.quickSub}>
                      {String(r["doctor_name"] ?? resolveName(data, "doctors", r["doctor_id"]))} ·{" "}
                      {String(r["exam_or_consult_type"])}
                    </small>
                  </div>
                  <StatusBadge value={r["status"]} />
                </div>
              ))}
            </div>
          )}
          <div className={styles.panelFooter}>
            <Link to="/$module" params={{ module: "agenda" }} className={styles.kpiLink}>
              Abrir agenda completa
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </section>
      </div>

      <div className={styles.mainGrid}>
        <section
          className={cn(
            styles.coverageCard,
            styles.spanTwo,
            isUltrasoundAlert && styles.coverageDanger,
          )}
        >
          <span className={cn(styles.coverageIcon, isUltrasoundAlert && styles.coverageIconDanger)}>
            {isUltrasoundAlert ? (
              <AlertTriangle className="h-5 w-5" />
            ) : (
              <ScanLine className="h-5 w-5" />
            )}
          </span>
          <div className={styles.quickMeta}>
            <div className={styles.coverageHead}>
              <h3 className={styles.quickTitle}>
                {coverage.ultrasound
                  ? `Próximo ultrassom · ${formatDateBr(coverage.day)}`
                  : "Cobertura de ultrassom"}
              </h3>
              {isUltrasoundAlert && <StatusBadge value="Folgas bloqueadas" tone="danger" />}
            </div>
            <p className={styles.panelSub}>
              {coverage.ultrasound
                ? `${coverage.remaining} funcionária(s) escaladas na recepção nesta data.`
                : "Configure os dias de ultrassom na agenda dos médicos."}
            </p>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link to="/$module" params={{ module: "folgas" }}>
              Ver escala
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        </section>

        <section className={styles.coverageCard}>
          <span className={cn(styles.coverageIcon, styles.iconAmber)}>
            <CreditCard className="h-5 w-5" />
          </span>
          <div className={styles.quickMeta}>
            <span className={styles.kpiLabel}>Vales pendentes</span>
            <strong className={styles.advancesValue}>{money(pendingAdvancesTotal)}</strong>
            <small className={styles.quickSub}>{pendingAdvancesCount} aguardando aprovação</small>
          </div>
          <Button variant="ghost" size="icon-sm" asChild>
            <Link to="/$module" params={{ module: "vales" }} aria-label="Ver vales">
              <ArrowUpRight className="h-4 w-4 text-primary" />
            </Link>
          </Button>
        </section>
      </div>

      {data.role === "admin" && balances.length > 0 && (
        <section className={styles.hoursCard}>
          <div className={styles.kpiTop}>
            <div>
              <h2 className={styles.panelTitle}>Saldo de banco de horas</h2>
              <p className={styles.panelSub}>
                Horas extras acumuladas já descontando folgas aprovadas
              </p>
            </div>
            <Link to="/$module" params={{ module: "horas" }} className={styles.kpiLink}>
              Ver banco de horas
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <div className={styles.hoursGrid}>
            {balances.map((e) => (
              <div key={String(e["id"])} className={styles.hourTile}>
                <span className={styles.hourName}>{String(e["full_name"])}</span>
                <strong className={styles.hourValue}>{hours(Number(e["minutes"]))}</strong>
              </div>
            ))}
          </div>
        </section>
      )}

      {form && (
        <Suspense fallback={null}>
          <RecordForm slug={form} onClose={() => setForm(null)} />
        </Suspense>
      )}
    </motion.div>
  );
}
