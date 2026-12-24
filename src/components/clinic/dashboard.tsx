import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import {
  ArrowDownLeft,
  ArrowRight,
  ArrowUpRight,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock3,
  CreditCard,
  FileCheck2,
  FileHeart,
  MoreHorizontal,
  Plus,
  ScanLine,
  ShieldCheck,
  TrendingUp,
  UserPlus,
  Users,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useClinic, PageHeading, Person, Status, resolveName } from "./layout";
import { hours, money, today, totals, leaveCoverage } from "@/lib/clinic";
import { RecordForm } from "./record-form";
export function Dashboard() {
  const data = useClinic();
  const [form, setForm] = useState<string | null>(null),
    [period, setPeriod] = useState("semana");
  const d = today();
  const finance = data.metrics?.finance ?? data.rows.financial_transactions,
    daily = finance.filter((r) => r["transaction_date"] === d),
    sum = totals(daily);
  const exams = data.rows.exam_results;
  const appointments = data.rows.appointments.filter((r) => r["scheduled_date"] === d);
  const open = data.rows.time_entries.filter(
    (r) => r["entry_date"] === d && !r["clock_out"] && r["clock_in"],
  );
  const ultrasound = data.rows.doctor_schedules.filter((r) => r["has_ultrasound"] && r["active"]);
  const activeEmployees = data.rows.employees.filter((r) => r["active"]);
  const chart = Array.from({ length: period === "semana" ? 7 : new Date().getDate() }, (_, i) => {
    const date = new Date(d + "T12:00:00");
    date.setDate(period === "semana" ? date.getDate() - (6 - i) : i + 1);
    const key = date.toLocaleDateString("en-CA");
    return {
      ...totals(finance.filter((r) => r["transaction_date"] === key)),
      label: date.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" }),
    };
  });
  const max = Math.max(...chart.flatMap((v) => [v.cash, v.card]), 1);
  const weekSum = chart.reduce((a, b) => a + b.all, 0);
  const kpi = data.metrics?.dashboard;
  const coverage = data.metrics?.coverage ?? { day: d, ...leaveCoverage(data.rows, d) };
  return (
    <>
      <PageHeading
        eyebrow="SEU DIA, EM UM SÓ LUGAR"
        title="Um bom dia começa com cuidado."
        description="Tudo o que você precisa para uma clínica mais organizada."
      >
        <div className="date-label">
          <CalendarDays size={16} />
          {new Date().toLocaleDateString("pt-BR", {
            day: "numeric",
            month: "long",
            year: "numeric",
          })}
        </div>
        <Button className="primary-button" onClick={() => setForm("agenda")}>
          <Plus size={16} />
          Novo agendamento
        </Button>
      </PageHeading>
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35 }}
        className="kpi-grid"
      >
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Faturamento do dia</span>
            <span className="kpi-icon teal">
              <Wallet size={19} />
            </span>
          </div>
          <div className="kpi-value">{money(sum.all)}</div>
          <div className="kpi-financial">
            <span>
              <i />
              Dinheiro <strong>{money(sum.cash)}</strong>
            </span>
            <span>
              <i />
              Cartão <strong>{money(sum.card)}</strong>
            </span>
          </div>
          <div className="kpi-bottom">
            <span className="positive">
              <TrendingUp size={13} />
              {kpi?.["receipts"] ?? daily.length} recebimentos
            </span>
            <span>hoje</span>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Exames liberados</span>
            <span className="kpi-icon blue">
              <FileCheck2 size={19} />
            </span>
          </div>
          <div className="kpi-value">
            {kpi?.["released"] ??
              exams.filter(
                (r) =>
                  String(r["released_at"] ?? r["exam_date"]).slice(0, 10) === d &&
                  r["status"] !== "Em análise",
              ).length}
            <small>exames hoje</small>
          </div>
          <div className="kpi-caption">Resultados prontos para entrega</div>
          <div className="kpi-bottom">
            <span className="positive">
              <Check size={13} />
              Prontos para o paciente
            </span>
            <Link to="/$module" params={{ module: "resultados" }}>
              <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Atendimentos de hoje</span>
            <span className="kpi-icon violet">
              <CalendarDays size={19} />
            </span>
          </div>
          <div className="kpi-value">
            {kpi?.["appointments"] ?? appointments.length}
            <small>agendamentos</small>
          </div>
          <div className="kpi-caption">
            {kpi?.["confirmed"] ?? appointments.filter((r) => r["status"] === "Confirmado").length}{" "}
            confirmados ·{" "}
            {kpi?.["requested"] ?? appointments.filter((r) => r["status"] === "Solicitado").length}{" "}
            aguardando confirmação
          </div>
          <div className="kpi-bottom">
            <span>
              <span className="tiny-dot" />
              Sua agenda está atualizada
            </span>
            <Link to="/$module" params={{ module: "agenda" }}>
              <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
        <div className="kpi-card">
          <div className="kpi-top">
            <span>Equipe em expediente</span>
            <span className="kpi-icon amber">
              <Users size={19} />
            </span>
          </div>
          <div className="kpi-value">
            {kpi?.["open"] ?? open.length}
            <small>de {kpi?.["employees"] ?? activeEmployees.length} funcionários</small>
          </div>
          <div className="team-avatar-line">
            {activeEmployees.slice(0, 3).map((e) => (
              <span key={e.id}>
                {String(e["full_name"])
                  .split(" ")
                  .map((s) => s[0])
                  .slice(0, 2)
                  .join("")}
              </span>
            ))}
            <small>Um time que cuida.</small>
          </div>
          <div className="kpi-bottom">
            <span className="positive">
              <span className="tiny-dot" />
              Ponto em dia
            </span>
            <Link to="/$module" params={{ module: "ponto" }}>
              <ArrowUpRight size={15} />
            </Link>
          </div>
        </div>
      </motion.div>
      <div className="dashboard-grid">
        <section className="panel revenue-panel">
          <div className="panel-header">
            <div>
              <h2>Movimento financeiro</h2>
              <p>Uma visão da saúde financeira da clínica</p>
            </div>
            <div className="segmented">
              <button
                className={period === "semana" ? "active" : ""}
                onClick={() => setPeriod("semana")}
              >
                Semana
              </button>
              <button className={period === "mes" ? "active" : ""} onClick={() => setPeriod("mes")}>
                Mês
              </button>
            </div>
          </div>
          <div className="chart-summary">
            <strong>{money(weekSum)}</strong>
            <span>{<small>Total recebido no período</small>}</span>
          </div>
          <div className="chart-legend">
            <span>
              <i />
              Dinheiro
            </span>
            <span>
              <i />
              Cartão
            </span>
          </div>
          <div className="bar-chart">
            <div className="chart-axis">
              {[1, 0.75, 0.5, 0.25, 0].map((v) => (
                <span key={v}>{money(max * v)}</span>
              ))}
            </div>
            <div className="chart-plot">
              <div className="chart-grid-lines">
                <i />
                <i />
                <i />
                <i />
                <i />
              </div>
              {chart.map((v, i) => (
                <div className="bar-group" key={i} title={money(v.all)}>
                  <div className="bars">
                    <div
                      className="bar cash"
                      style={{ height: `${Math.max(2, (v.cash / max) * 95)}%` }}
                    />
                    <div
                      className="bar card"
                      style={{ height: `${Math.max(2, (v.card / max) * 95)}%` }}
                    />
                  </div>
                  <span>{v.label}</span>
                </div>
              ))}
            </div>
          </div>
          <div className="panel-footer">
            <span>
              <span className="online-dot" />
              {data.demo
                ? "Valores ilustrativos da demonstração"
                : "Valores dos recebimentos registrados"}
            </span>
            <Link to="/$module" params={{ module: "financeiro" }}>
              Ver financeiro
              <ArrowRight size={14} />
            </Link>
          </div>
        </section>
        <section className="panel quick-panel">
          <div className="panel-header">
            <div>
              <h2>O que vamos fazer?</h2>
              <p>Menos cliques, mais cuidado.</p>
            </div>
            <span className="sparkle">✧</span>
          </div>
          <div className="quick-actions">
            {[
              {
                icon: UserPlus,
                label: "Cadastrar paciente",
                sub: "Uma nova história de cuidado",
                slug: "pacientes",
              },
              {
                icon: FileHeart,
                label: "Enviar resultado",
                sub: "Laudos seguros e acessíveis",
                slug: "resultados",
              },
              {
                icon: Wallet,
                label: "Registrar recebimento",
                sub: "Organize as entradas do dia",
                slug: "financeiro",
              },
              {
                icon: Clock3,
                label: "Registrar meu ponto",
                sub: "Sua jornada sempre em dia",
                slug: "ponto",
              },
            ].map(({ icon: Icon, label, sub, slug }) => (
              <button
                key={slug}
                onClick={() => (slug === "ponto" ? setForm("punch") : setForm(slug))}
              >
                <span className="quick-icon">
                  <Icon size={20} />
                </span>
                <div>
                  <strong>{label}</strong>
                  <small>{sub}</small>
                </div>
                <ChevronRight size={16} />
              </button>
            ))}
          </div>
          <div className="care-note">
            <ShieldCheck size={19} />
            <span>
              Mais organização.
              <br />
              <strong>Mais tempo para cuidar.</strong>
            </span>
          </div>
        </section>
        <section className="panel results-panel">
          <div className="panel-header">
            <div>
              <h2>Últimos resultados</h2>
              <p>Cada resultado, um próximo passo no cuidado</p>
            </div>
            <Link to="/$module" params={{ module: "resultados" }} className="text-link">
              Ver todos
              <ArrowUpRight size={14} />
            </Link>
          </div>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  <th>Paciente</th>
                  <th>Exame</th>
                  <th>Status</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {exams.slice(0, 5).map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Person name={resolveName(data, "patients", r["patient_id"])} />
                    </td>
                    <td>
                      <strong className="table-main">{r["title"]}</strong>
                      <small className="table-sub">{r["category"]}</small>
                    </td>
                    <td>
                      <Status value={r["status"]} />
                    </td>
                    <td>
                      <Link
                        className="icon-button"
                        aria-label={`Ver ${r["title"]}`}
                        to="/$module"
                        params={{ module: "resultados" }}
                      >
                        <ChevronRight size={16} />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {!exams.length && (
              <div className="empty-state">Nenhum resultado enviado. Comece enviando um laudo.</div>
            )}
          </div>
          <div className="panel-footer">
            <span>
              <FileCheck2 size={13} />
              {exams.length} resultados cadastrados
            </span>
            <button onClick={() => setForm("resultados")}>
              Enviar resultado
              <Plus size={14} />
            </button>
          </div>
        </section>
        <section className="panel agenda-panel">
          <div className="panel-header">
            <div>
              <h2>Próximos atendimentos</h2>
              <p>Uma agenda que acolhe</p>
            </div>
            <span className="soft-tag">Hoje</span>
          </div>
          <div className="appointment-list">
            {appointments.slice(0, 4).map((r, i) => (
              <div key={r.id} className={`appointment-item ${i === 1 ? "highlighted" : ""}`}>
                <div className="appointment-time">
                  {String(r["scheduled_time"]).slice(0, 5)}
                  <small>30 min</small>
                </div>
                <div className="appointment-rule" />
                <div className="appointment-detail">
                  <strong>{resolveName(data, "patients", r["patient_id"])}</strong>
                  <small>{resolveName(data, "doctors", r["doctor_id"])}</small>
                  <span>{r["exam_or_consult_type"]}</span>
                </div>
                <i className={`appointment-dot dot-${i}`} />
              </div>
            ))}
            {!appointments.length && (
              <div className="empty-state">Sua agenda está livre para novos atendimentos.</div>
            )}
          </div>
          <div className="panel-footer">
            <Link to="/$module" params={{ module: "agenda" }}>
              Abrir agenda completa
              <ArrowRight size={14} />
            </Link>
          </div>
        </section>
      </div>
      <div className="bottom-grid">
        <section className="coverage-card">
          <span className="coverage-icon">
            <ScanLine size={24} />
          </span>
          <div>
            <span className="eyebrow">ATENDIMENTO DE ULTRASSOM</span>
            <h3>
              {coverage.ultrasound
                ? `Próximo ultrassom · ${coverage.day}`
                : "Organize o próximo atendimento"}
            </h3>
            <p>
              {ultrasound.length
                ? `${kpi?.["employees"] ?? activeEmployees.length} funcionários ativos na recepção · Confira a escala de folgas`
                : "Configure os dias de ultrassom na agenda dos médicos"}
            </p>
          </div>
          <Link to="/$module" params={{ module: "folgas" }} className="coverage-link">
            Ver escala
            <ArrowUpRight size={16} />
          </Link>
        </section>
        <section className="panel advances-card">
          <span className="kpi-icon amber">
            <CreditCard size={20} />
          </span>
          <div>
            <span>Vales pendentes</span>
            <strong>
              {money(
                (data.metrics?.advances ?? data.rows.salary_advances)
                  .filter((r) => r["status"] === "Pendente")
                  .reduce((n, r) => n + Number(r["amount"]), 0),
              )}
            </strong>
            <small>
              {data.rows.salary_advances.filter((r) => r["status"] === "Pendente").length}{" "}
              solicitação aguardando aprovação
            </small>
          </div>
          <Link to="/$module" params={{ module: "vales" }} aria-label="Ver vales">
            <ArrowUpRight size={18} />
          </Link>
        </section>
      </div>
      {data.role === "admin" && (
        <section className="panel dashboard-hours">
          <div className="panel-header">
            <div>
              <h2>Saldo de horas da equipe</h2>
              <p>Horas extras acumuladas, descontando as folgas aprovadas.</p>
            </div>
            <Link className="text-link" to="/$module" params={{ module: "horas" }}>
              Ver banco de horas
            </Link>
          </div>
          <div className="hours-preview">
            {(
              data.metrics?.balances ??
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
              }))
            ).map((e) => (
              <div key={e.id}>
                <span>{String(e["full_name"])}</span>
                <strong>{hours(Number(e["minutes"]))}</strong>
              </div>
            ))}
          </div>
        </section>
      )}
      <RecordForm slug={form} onClose={() => setForm(null)} />
    </>
  );
}
