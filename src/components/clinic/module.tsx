import { useState } from "react";
import { Link } from "@tanstack/react-router";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import {
  Plus,
  Download,
  Search,
  Pencil,
  Trash2,
  CalendarDays,
  Check,
  Clock3,
  FileText,
  ArrowRight,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Dialog, DialogContent, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useClinic, PageHeading, Status, resolveName, Person } from "./layout";
import { RecordForm, ClockDisplay } from "./record-form";
import {
  modules,
  money,
  hours,
  today,
  totals,
  canWrite,
  leaveCoverage,
  scheduleMatches,
  type Row,
  type Table,
} from "@/lib/clinic";
import {
  getModuleRecords,
  saveClinicRecord,
  deleteClinicRecord,
  punchClock,
} from "@/lib/clinic.functions";
import { supabase } from "@/integrations/supabase/client";
export type Filters = {
  q?: string | undefined;
  date?: string | undefined;
  month?: string | undefined;
  status?: string | undefined;
  category?: string | undefined;
  payment?: string | undefined;
  employee?: string | undefined;
  page?: number | undefined;
};
type Column = readonly [string, string];
const columns: Record<string, Column[]> = {
  pacientes: [
    ["full_name", "Paciente"],
    ["cpf", "CPF"],
    ["birth_date", "Nascimento"],
    ["phone", "Telefone"],
    ["email", "E-mail"],
  ],
  medicos: [
    ["full_name", "Médico"],
    ["crm", "CRM"],
    ["specialty", "Especialidade"],
    ["active", "Status"],
  ],
  agenda: [
    ["scheduled_date", "Data"],
    ["scheduled_time", "Horário"],
    ["patient_name", "Paciente"],
    ["doctor_name", "Médico"],
    ["exam_or_consult_type", "Atendimento"],
    ["status", "Status"],
  ],
  resultados: [
    ["patient_name", "Paciente"],
    ["title", "Exame"],
    ["category", "Categoria"],
    ["exam_date", "Data"],
    ["status", "Status"],
    ["released_at", "Liberação"],
    ["viewed_at", "Visualização"],
  ],
  procedimentos: [
    ["name", "Procedimento"],
    ["financial_category", "Categoria"],
    ["price_cash", "Dinheiro"],
    ["price_card", "Cartão"],
    ["active", "Status"],
  ],
  financeiro: [
    ["transaction_date", "Data"],
    ["patient_name", "Paciente"],
    ["procedure_name", "Procedimento"],
    ["financial_category", "Categoria"],
    ["payment_method", "Pagamento"],
    ["amount", "Valor"],
  ],
  caixa: [
    ["closing_date", "Data"],
    ["closed_by_name", "Responsável"],
    ["system_total_cash", "Dinheiro"],
    ["system_total_card", "Cartão"],
    ["declared_cash", "Conferido em dinheiro"],
    ["declared_card", "Conferido em cartão"],
  ],
  funcionarios: [
    ["full_name", "Funcionário"],
    ["job_title", "Cargo"],
    ["base_salary", "Salário base"],
    ["expected_lunch_out", "Almoço padrão"],
    ["expected_clock_out", "Saída padrão"],
    ["active", "Status"],
  ],
  ponto: [
    ["employee_name", "Funcionário"],
    ["entry_date", "Data"],
    ["clock_in", "Entrada"],
    ["lunch_out", "Saída almoço"],
    ["lunch_in", "Retorno almoço"],
    ["clock_out", "Saída final"],
    ["overtime_minutes", "Horas a mais"],
    ["notes", "Justificativa"],
  ],
  horas: [
    ["employee_name", "Funcionário"],
    ["entry_date", "Data"],
    ["lunch_out", "Saída almoço"],
    ["clock_out", "Saída final"],
    ["overtime_minutes", "Horas a mais"],
  ],
  folgas: [
    ["employee_name", "Funcionário"],
    ["off_date", "Data"],
    ["status", "Status"],
    ["hours_deducted", "Horas abatidas"],
    ["notes", "Observações"],
  ],
  vales: [
    ["employee_name", "Funcionário"],
    ["request_date", "Data"],
    ["amount", "Valor"],
    ["reason", "Motivo"],
    ["status", "Status"],
  ],
  horarios: [
    ["doctor_name", "Médico"],
    ["specific_date", "Data"],
    ["day_of_week", "Dia da semana"],
    ["start_time", "Início"],
    ["end_time", "Fim"],
    ["service_type", "Atendimento"],
    ["has_ultrasound", "Ultrassom"],
    ["active", "Status"],
  ],
  usuarios: [
    ["user_id", "Usuário"],
    ["role", "Permissão"],
  ],
};
function Choice({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: string[];
  onChange: (v: string) => void;
}) {
  return (
    <Select value={value || "all"} onValueChange={(v) => onChange(v === "all" ? "" : v)}>
      <SelectTrigger aria-label={label}>
        <SelectValue placeholder={label} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="all">{label}: todos</SelectItem>
        {options.map((v) => (
          <SelectItem key={v} value={v}>
            {v}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
export function ClinicModule({
  slug,
  filters,
  onFilter,
}: {
  slug: string;
  filters: Filters;
  onFilter: (f: Filters) => void;
}) {
  const data = useClinic(),
    query = useQueryClient(),
    fetchRecords = useServerFn(getModuleRecords),
    save = useServerFn(saveClinicRecord),
    remove = useServerFn(deleteClinicRecord),
    punch = useServerFn(punchClock);
  const info = modules.find((m) => m.slug === slug)!;
  const [form, setForm] = useState<string | null>(null),
    [record, setRecord] = useState<Row | undefined>(),
    [deleting, setDeleting] = useState<Row | null>(null),
    [working, setWorking] = useState(false);
  const table = info.table;
  const page = Math.max(1, filters.page ?? 1),
    date = filters.date ?? (["financeiro", "caixa", "agenda"].includes(slug) ? today() : ""),
    month =
      filters.month ??
      (["ponto", "horas", "folgas", "vales"].includes(slug) ? today().slice(0, 7) : "");
  const key = ["records", table, { ...filters, date, month, page }];
  const list = useQuery({
    queryKey: key,
    queryFn: () =>
      fetchRecords({
        data: {
          table,
          page,
          q: filters.q ?? "",
          date,
          month,
          status: filters.status ?? "",
          category: filters.category ?? "",
          payment: filters.payment ?? "",
          employee: filters.employee ?? "",
          size: 25,
        },
      }),
    enabled: !data.demo,
  });
  const metrics = useQuery({
    queryKey: ["metrics", date, month],
    enabled: !data.demo,
    queryFn: async () => {
      const { data: result, error } = await supabase.rpc("clinic_metrics", {
        day: date || (month ? month + "-01" : today()),
      });
      if (error) throw new Error("Não foi possível carregar os totais.");
      return result as unknown as { finance: Row[]; balances: Row[]; advances: Row[] };
    },
  });
  const finance =
    metrics.data?.finance ?? data.metrics?.finance ?? data.rows.financial_transactions;
  const daily = finance.filter((r) => r["transaction_date"] === (date || today()));
  const summary = totals(daily);
  const demoRows = data.rows[table]
    .map(
      (r) =>
        ({
          ...r,
          patient_name: resolveName(data, "patients", r["patient_id"]),
          doctor_name: resolveName(data, "doctors", r["doctor_id"]),
          employee_name: resolveName(data, "employees", r["employee_id"]),
          procedure_name:
            data.rows.exam_catalog.find((c) => c.id === r["exam_catalog_id"])?.["name"] ?? "—",
        }) as Row,
    )
    .filter((r) => {
      const dateField = {
        appointments: "scheduled_date",
        financial_transactions: "transaction_date",
        cash_closings: "closing_date",
        time_entries: "entry_date",
        salary_advances: "request_date",
        employee_days_off: "off_date",
        exam_results: "exam_date",
      }[table as string];
      return (
        (!date || !dateField || r[dateField] === date) &&
        (!month || !dateField || String(r[dateField]).startsWith(month)) &&
        (!filters.q ||
          String(r["full_name"] ?? r["name"] ?? r["title"] ?? "")
            .toLowerCase()
            .includes(filters.q.toLowerCase())) &&
        (!filters.status || r["status"] === filters.status) &&
        (!filters.category ||
          r["category"] === filters.category ||
          r["financial_category"] === filters.category) &&
        (!filters.payment || r["payment_method"] === filters.payment) &&
        (!filters.employee || r["employee_id"] === filters.employee)
      );
    });
  const rows = data.demo ? demoRows.slice((page - 1) * 25, page * 25) : (list.data?.rows ?? []),
    count = data.demo ? demoRows.length : (list.data?.count ?? 0);
  function refresh() {
    void query.invalidateQueries({ queryKey: ["clinic"] });
    void query.invalidateQueries({ queryKey: ["records"] });
    void query.invalidateQueries({ queryKey: ["metrics"] });
    void query.invalidateQueries({ queryKey: ["coverage"] });
    void query.invalidateQueries({ queryKey: ["slots"] });
  }
  const update = useMutation({
    mutationFn: async ({ r, status }: { r: Row; status: string }) => {
      if (data.demo) {
        if (slug === "folgas" && status === "Aprovado") {
          const cov = leaveCoverage(data.rows, String(r["off_date"]));
          if (cov.ultrasound && cov.remaining <= 1)
            throw new Error("Folga bloqueada: mantenha pelo menos uma funcionária no ultrassom.");
          if (r["deduct_from_overtime"]) {
            const balance =
              data.rows.time_entries
                .filter((t) => t["employee_id"] === r["employee_id"])
                .reduce((n, t) => n + Number(t["overtime_minutes"]), 0) -
              data.rows.employee_days_off
                .filter((t) => t["employee_id"] === r["employee_id"] && t["status"] === "Aprovado")
                .reduce((n, t) => n + Number(t["hours_deducted"]) * 60, 0);
            if (balance < 480) throw new Error("Saldo insuficiente para descontar 8h de folga.");
          }
        }
        query.setQueryData(["clinic"], {
          ...data,
          rows: {
            ...data.rows,
            [table]: data.rows[table].map((x) =>
              x.id === r.id
                ? {
                    ...x,
                    status,
                    hours_deducted:
                      slug === "folgas" && status === "Aprovado" && r["deduct_from_overtime"]
                        ? 8
                        : (x["hours_deducted"] ?? 0),
                  }
                : x,
            ),
          },
        });
        return;
      }
      await save({ data: { table, id: r.id, values: { status } } });
    },
    onSuccess: () => {
      if (!data.demo) refresh();
      toast.success(data.demo ? "Status atualizado na demonstração." : "Status atualizado.");
    },
    onError: (e) => toast.error(e.message),
  });
  const punchMutation = useMutation({
    mutationFn: async (kind: "clock_in" | "lunch_out" | "lunch_in" | "clock_out") => {
      if (data.demo) {
        const e = data.rows.employees.find((e) => e["profile_id"] === data.userId);
        const r = data.rows.time_entries.find(
          (r) => r["employee_id"] === e?.id && r["entry_date"] === today(),
        );
        const kinds = ["clock_in", "lunch_out", "lunch_in", "clock_out"];
        const index = kinds.indexOf(kind);
        if (!r || r[kind] || (index > 0 && !r[kinds[index - 1] ?? ""]))
          throw new Error("Respeite a sequência das marcações de ponto.");
        query.setQueryData(["clinic"], {
          ...data,
          rows: {
            ...data.rows,
            time_entries: data.rows.time_entries.map((x) =>
              x.id === r.id
                ? {
                    ...x,
                    [kind]: new Date().toLocaleTimeString("pt-BR", {
                      timeZone: "America/Sao_Paulo",
                    }),
                  }
                : x,
            ),
          },
        });
        return;
      }
      await punch({ data: kind });
    },
    onSuccess: () => {
      if (!data.demo) refresh();
      toast.success("Ponto registrado" + (data.demo ? " na demonstração." : "."));
    },
    onError: (e) => toast.error(e.message),
  });
  async function deleteRecord() {
    if (!deleting) return;
    setWorking(true);
    try {
      if (data.demo)
        query.setQueryData(["clinic"], {
          ...data,
          rows: { ...data.rows, [table]: data.rows[table].filter((r) => r.id !== deleting.id) },
        });
      else {
        await remove({ data: { table, id: deleting.id } });
        refresh();
      }
      setDeleting(null);
      toast.success("Registro excluído.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível excluir.");
    } finally {
      setWorking(false);
    }
  }
  async function downloadReport(r: Row) {
    setWorking(true);
    try {
      let transactions: Row[] = [];
      if (data.demo)
        transactions = data.rows.financial_transactions
          .filter((t) => t["transaction_date"] === r["closing_date"])
          .map((t) => ({
            ...t,
            patient_name: resolveName(data, "patients", t["patient_id"]),
            procedure_name:
              data.rows.exam_catalog.find((c) => c.id === t["exam_catalog_id"])?.["name"] ?? "—",
          }));
      else {
        let p = 1;
        for (;;) {
          const result = await fetchRecords({
            data: {
              table: "financial_transactions",
              page: p,
              size: 100,
              q: "",
              date: String(r["closing_date"]),
              month: "",
              status: "",
              category: "",
              payment: "",
              employee: "",
            },
          });
          transactions.push(...result.rows);
          if (transactions.length >= result.count) break;
          if (!result.rows.length)
            throw new Error("Não foi possível carregar todos os recebimentos.");
          p++;
        }
      }
      const { cashPdf } = await import("@/lib/clinic-pdf");
      await cashPdf(r, transactions, data.demo);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar o relatório.");
    } finally {
      setWorking(false);
    }
  }
  async function examFile(r: Row, download: boolean) {
    if (data.demo) {
      toast.info("Laudo fictício: não há arquivo clínico na demonstração.");
      return;
    }
    if (!r["file_path"]) {
      toast.error("Este resultado ainda não tem arquivo.");
      return;
    }
    setWorking(true);
    try {
      const { data: url, error } = await supabase.storage
        .from("exam-results")
        .createSignedUrl(String(r["file_path"]), 60, download ? { download: true } : undefined);
      if (error || !url) throw new Error("Não foi possível acessar o laudo.");
      const { error: markError } = await supabase.rpc("mark_exam_access", {
        exam_id: r.id,
        download,
      });
      if (markError) throw new Error("Não foi possível registrar o acesso ao resultado.");
      window.location.assign(url.signedUrl);
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível abrir.");
    } finally {
      setWorking(false);
    }
  }
  const write = canWrite(slug, data.role);
  const editable =
    write &&
    !["caixa", "financeiro"].includes(slug) &&
    (slug !== "funcionarios" || data.role === "admin") &&
    (slug !== "agenda" || data.role !== "paciente");
  const balances =
    metrics.data?.balances ??
    data.metrics?.balances ??
    data.rows.employees.map((e) => ({
      id: e.id,
      full_name: e["full_name"] ?? "",
      minutes:
        data.rows.time_entries
          .filter((t) => t["employee_id"] === e.id)
          .reduce((n, t) => n + Number(t["overtime_minutes"]), 0) -
        data.rows.employee_days_off
          .filter((d) => d["employee_id"] === e.id && d["status"] === "Aprovado")
          .reduce((n, d) => n + Number(d["hours_deducted"]) * 60, 0),
    }));
  const values = (r: Row, k: string) => {
    const v = r[k];
    if (k === "active") return <Status value={v ? "Ativo" : "Inativo"} />;
    if (k === "status") return <Status value={v} />;
    if (
      [
        "amount",
        "base_salary",
        "price_cash",
        "price_card",
        "system_total_cash",
        "system_total_card",
        "declared_cash",
        "declared_card",
      ].includes(k)
    )
      return money(v);
    if (k === "overtime_minutes") return hours(Number(v ?? 0));
    if (k === "day_of_week")
      return v === null || v === undefined
        ? "—"
        : ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"][Number(v)];
    if (k === "has_ultrasound") return v ? "Sim" : "Não";
    if (k === "user_id")
      return String(data.rows.profiles.find((p) => p.id === v)?.["full_name"] ?? v);
    if (["released_at", "viewed_at"].includes(k))
      return v ? new Date(String(v)).toLocaleString("pt-BR") : "—";
    return String(v ?? "—");
  };
  const resultSlug = slug === "portal";
  const col = columns[slug] ?? columns["resultados"]!;
  return (
    <>
      <PageHeading
        eyebrow={resultSlug ? "SEU PORTAL DE CUIDADO" : "CALAZANS MEDICINA E DIAGNÓSTICO"}
        title={info.label}
        description={info.description}
      >
        {slug === "medicos" && (
          <Button variant="outline" asChild>
            <Link to="/$module" params={{ module: "horarios" }}>
              Configurar horários
            </Link>
          </Button>
        )}
        {write && info.action && (
          <Button
            onClick={() => {
              setRecord(undefined);
              setForm(slug);
            }}
          >
            <Plus size={16} />
            {info.action}
          </Button>
        )}
      </PageHeading>
      {["financeiro", "caixa"].includes(slug) && (
        <>
          <div className="kpi-grid module-kpis">
            {[
              ["Dinheiro", summary.cash],
              ["Cartão", summary.card],
              ["Total do dia", summary.all],
            ].map(([label, total]) => (
              <div className="kpi-card" key={String(label)}>
                <span>{label}</span>
                <strong className="kpi-value">{money(total)}</strong>
              </div>
            ))}
          </div>
          <section className="panel category-summary">
            <h2>Resumo por categoria · {date}</h2>
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Categoria</th>
                    <th>Dinheiro</th>
                    <th>Cartão</th>
                    <th>Total</th>
                  </tr>
                </thead>
                <tbody>
                  {["Laboratorial", "Clínico", "Imagem"].map((c) => {
                    const t = totals(daily.filter((r) => r["financial_category"] === c));
                    return (
                      <tr key={c}>
                        <td>{c}</td>
                        <td>{money(t.cash)}</td>
                        <td>{money(t.card)}</td>
                        <td>{money(t.all)}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </>
      )}
      {slug === "ponto" && (
        <section className="panel punch-panel">
          <ClockDisplay />
          <div className="heading-actions">
            {(["clock_in", "lunch_out", "lunch_in", "clock_out"] as const).map((kind, i) => (
              <Button
                key={kind}
                variant="outline"
                disabled={punchMutation.isPending}
                onClick={() => punchMutation.mutate(kind)}
              >
                <Clock3 size={16} />
                {["Entrada", "Saída Almoço", "Retorno Almoço", "Saída Final"][i]}
              </Button>
            ))}
          </div>
        </section>
      )}
      {slug === "horas" && (
        <>
          <p className="module-note">
            Jornada de 8h. Apenas os excessos positivos da saída para almoço e da saída final entram
            no saldo.
          </p>
          <div className="kpi-grid module-kpis">
            {balances.map((e) => (
              <div className="kpi-card" key={e.id}>
                <span>{String(e["full_name"])}</span>
                <strong className="kpi-value">{hours(Number(e["minutes"]))}</strong>
                <Button variant="outline" asChild>
                  <Link to="/$module" params={{ module: "folgas" }} search={{ employee: e.id }}>
                    Solicitar folga e abater 8h
                  </Link>
                </Button>
              </div>
            ))}
          </div>
        </>
      )}
      {slug === "vales" && (
        <>
          <div className="kpi-grid module-kpis">
            {["Pendente", "Aprovado", "Descontado na Folha"].map((status) => (
              <div className="kpi-card" key={status}>
                <span>{status} · mês selecionado</span>
                <strong className="kpi-value">
                  {money(
                    (
                      metrics.data?.advances ??
                      data.rows.salary_advances.filter((r) =>
                        String(r["request_date"]).startsWith(month),
                      )
                    )
                      .filter((r) => r["status"] === status)
                      .reduce((n, r) => n + Number(r["amount"]), 0),
                  )}
                </strong>
              </div>
            ))}
          </div>
          <div className="panel employee-summary">
            {data.rows.employees
              .filter((e) => data.role === "admin" || data.demo || e["profile_id"] === data.userId)
              .map((e) => (
                <p key={e.id}>
                  <strong>{String(e["full_name"])}</strong> · Vales pagos:{" "}
                  {money(
                    (metrics.data?.advances ?? data.rows.salary_advances)
                      .filter(
                        (r) =>
                          r["employee_id"] === e.id &&
                          ["Aprovado", "Descontado na Folha"].includes(String(r["status"])),
                      )
                      .reduce((n, r) => n + Number(r["amount"]), 0),
                  )}{" "}
                  · Salário base: {money(e["base_salary"])}
                </p>
              ))}
          </div>
        </>
      )}
      {slug === "folgas" && (
        <CoverageCalendar month={month} onDate={(d) => onFilter({ date: d, page: 1 })} />
      )}
      {(slug === "agenda" || slug === "portal") && (
        <AvailableAgenda
          onRequest={() => {
            setRecord(undefined);
            setForm("agenda");
          }}
        />
      )}
      {slug === "portal" && !data.demo && !data.rows.patients.length && (
        <div className="module-note">
          Sua conta ainda não está vinculada a um cadastro de paciente. Peça à recepção para
          vinculá-la aos seus exames.
        </div>
      )}
      <section className="panel records-panel">
        <div className="module-filters">
          <div className="filter-search">
            <Search size={16} />
            <Input
              aria-label="Buscar registros"
              placeholder="Buscar por nome ou exame"
              value={filters.q ?? ""}
              onChange={(e) => onFilter({ q: e.target.value, page: 1 })}
            />
          </div>
          {["agenda", "resultados", "portal", "financeiro", "caixa", "folgas"].includes(slug) && (
            <Input
              type="date"
              aria-label="Filtrar por data"
              value={date}
              onChange={(e) => onFilter({ date: e.target.value, page: 1 })}
            />
          )}{" "}
          {["ponto", "horas", "folgas", "vales"].includes(slug) && (
            <Input
              type="month"
              aria-label="Filtrar por mês"
              value={month}
              onChange={(e) => onFilter({ month: e.target.value, date: "", page: 1 })}
            />
          )}
          {["resultados", "portal", "financeiro"].includes(slug) && (
            <Choice
              label="Categoria"
              value={filters.category ?? ""}
              options={
                slug === "financeiro"
                  ? ["Laboratorial", "Clínico", "Imagem"]
                  : ["Laboratorial", "Ultrassom", "Endoscopia", "Colonoscopia"]
              }
              onChange={(v) => onFilter({ category: v, page: 1 })}
            />
          )}{" "}
          {slug === "financeiro" && (
            <Choice
              label="Pagamento"
              value={filters.payment ?? ""}
              options={["Dinheiro", "Cartão"]}
              onChange={(v) => onFilter({ payment: v, page: 1 })}
            />
          )}{" "}
          {["resultados", "portal", "agenda", "vales", "folgas"].includes(slug) && (
            <Choice
              label="Status"
              value={filters.status ?? ""}
              options={
                ["resultados", "portal"].includes(slug)
                  ? ["Em análise", "Disponível", "Entregue"]
                  : slug === "agenda"
                    ? ["Solicitado", "Confirmado", "Em atendimento", "Concluído", "Cancelado"]
                    : slug === "vales"
                      ? ["Pendente", "Aprovado", "Recusado", "Descontado na Folha"]
                      : ["Pendente", "Aprovado", "Recusado"]
              }
              onChange={(v) => onFilter({ status: v, page: 1 })}
            />
          )}{" "}
          {["ponto", "horas", "folgas", "vales"].includes(slug) && (
            <Select
              value={filters.employee || "all"}
              onValueChange={(v) => onFilter({ employee: v === "all" ? "" : v, page: 1 })}
            >
              <SelectTrigger aria-label="Filtrar funcionário">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">Todos os funcionários</SelectItem>
                {data.rows.employees.map((e) => (
                  <SelectItem key={e.id} value={e.id}>
                    {String(e["full_name"])}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          )}
        </div>
        {list.isError ? (
          <div role="alert" className="empty-state">
            Não foi possível carregar os registros.
            <Button
              onClick={() => {
                void list.refetch();
              }}
            >
              Tentar novamente
            </Button>
          </div>
        ) : !data.demo && list.isPending ? (
          <div className="empty-state">Carregando registros…</div>
        ) : resultSlug ? (
          <div className="result-grid">
            {rows.map((r) => (
              <article className="result-card" key={r.id}>
                <FileText size={24} />
                <Status value={r["status"]} />
                <h2>{String(r["title"])}</h2>
                <p>
                  {String(r["category"])} · {String(r["exam_date"])}
                </p>
                <small>{String(r["doctor_name"] ?? "Médico não vinculado")}</small>
                <div className="heading-actions">
                  <Button
                    variant="outline"
                    disabled={working || r["status"] === "Em análise"}
                    onClick={() => {
                      void examFile(r, false);
                    }}
                  >
                    Visualizar
                  </Button>
                  <Button
                    disabled={working || r["status"] === "Em análise"}
                    onClick={() => {
                      void examFile(r, true);
                    }}
                  >
                    <Download size={14} />
                    Baixar laudo
                  </Button>
                </div>
              </article>
            ))}
          </div>
        ) : (
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {col.map(([k, label]) => (
                    <th key={k}>{label}</th>
                  ))}
                  <th>Ações</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    {col.map(([k]) => (
                      <td key={k}>{values(r, k)}</td>
                    ))}
                    <td>
                      <div className="row-actions">
                        {editable && (
                          <Button
                            size="sm"
                            variant="outline"
                            aria-label={`Editar registro ${r.id}`}
                            onClick={() => {
                              setRecord(r);
                              setForm(slug);
                            }}
                          >
                            <Pencil size={14} />
                          </Button>
                        )}
                        {slug === "resultados" && (
                          <>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={working}
                              onClick={() => {
                                void examFile(r, false);
                              }}
                            >
                              Visualizar
                            </Button>
                            <Button
                              size="sm"
                              variant="outline"
                              disabled={working}
                              onClick={() => {
                                void examFile(r, true);
                              }}
                            >
                              Baixar
                            </Button>
                            {write && r["status"] === "Em análise" && (
                              <Button
                                size="sm"
                                disabled={update.isPending}
                                onClick={() => update.mutate({ r, status: "Disponível" })}
                              >
                                Liberar
                              </Button>
                            )}
                            {write && r["status"] === "Disponível" && (
                              <Button
                                size="sm"
                                disabled={update.isPending}
                                onClick={() => update.mutate({ r, status: "Entregue" })}
                              >
                                Entregar
                              </Button>
                            )}
                          </>
                        )}
                        {slug === "caixa" && (
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={working}
                            onClick={() => {
                              void downloadReport(r);
                            }}
                          >
                            <Download size={14} />
                            Baixar PDF
                          </Button>
                        )}
                        {["vales", "folgas"].includes(slug) &&
                          data.role === "admin" &&
                          r["status"] === "Pendente" && (
                            <>
                              <Button
                                size="sm"
                                disabled={update.isPending}
                                onClick={() => update.mutate({ r, status: "Aprovado" })}
                              >
                                Aprovar
                              </Button>
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={update.isPending}
                                onClick={() => update.mutate({ r, status: "Recusado" })}
                              >
                                Recusar
                              </Button>
                            </>
                          )}
                        {slug === "vales" &&
                          data.role === "admin" &&
                          r["status"] === "Aprovado" && (
                            <Button
                              size="sm"
                              disabled={update.isPending}
                              variant="outline"
                              onClick={() => update.mutate({ r, status: "Descontado na Folha" })}
                            >
                              Descontado na Folha
                            </Button>
                          )}
                        {data.role === "admin" &&
                          [
                            "pacientes",
                            "medicos",
                            "funcionarios",
                            "procedimentos",
                            "horarios",
                            "usuarios",
                            "agenda",
                          ].includes(slug) && (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Excluir registro ${r.id}`}
                              onClick={() => setDeleting(r)}
                            >
                              <Trash2 size={14} />
                            </Button>
                          )}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {(!list.isPending && rows.length === 0) || (data.demo && rows.length === 0) ? (
          <div className="empty-state">
            <FileText size={28} />
            <h3>Nenhum registro encontrado</h3>
            <p>Altere os filtros ou cadastre o primeiro registro.</p>
          </div>
        ) : null}
        <div className="panel-footer">
          <span>
            {count} registro(s) · Página {page}
          </span>
          <div className="heading-actions">
            <Button
              variant="outline"
              size="sm"
              disabled={page <= 1}
              onClick={() => onFilter({ page: page - 1 })}
            >
              Anterior
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={page * 25 >= count}
              onClick={() => onFilter({ page: page + 1 })}
            >
              Próxima
            </Button>
          </div>
        </div>
      </section>
      <RecordForm
        slug={form}
        onClose={() => {
          setForm(null);
          setRecord(undefined);
        }}
        {...(record ? { record } : {})}
      />
      <Dialog open={Boolean(deleting)} onOpenChange={(v) => !v && setDeleting(null)}>
        <DialogContent>
          <DialogTitle>Excluir registro?</DialogTitle>
          <DialogDescription>
            A exclusão não pode ser desfeita. Registros vinculados a outros dados serão preservados.
          </DialogDescription>
          <div className="heading-actions">
            <Button variant="outline" onClick={() => setDeleting(null)}>
              Cancelar
            </Button>
            <Button
              variant="destructive"
              disabled={working}
              onClick={() => {
                void deleteRecord();
              }}
            >
              Confirmar exclusão
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
function CoverageCalendar({ month, onDate }: { month: string; onDate: (d: string) => void }) {
  const data = useClinic();
  const selected = month || today().slice(0, 7);
  const start = new Date(selected + "-01T12:00:00");
  const days = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const live = useQuery({
    queryKey: ["coverage", selected],
    enabled: !data.demo,
    queryFn: async () => {
      const { data: r, error } = await supabase.rpc("clinic_leave_calendar", {
        month_start: selected + "-01",
      });
      if (error) throw new Error("Não foi possível carregar a cobertura.");
      return r as unknown as Array<{
        day: string;
        ultrasound: boolean;
        remaining: number;
        available: boolean;
      }>;
    },
  });
  return (
    <section className="panel coverage-calendar">
      <h2>Escala de cobertura · {selected}</h2>
      <p>Nos dias de ultrassom, pelo menos uma funcionária deve permanecer na recepção.</p>
      {live.isError ? (
        <p role="alert">Não foi possível carregar a escala.</p>
      ) : (
        <div className="calendar-grid">
          {Array.from({ length: days }, (_, i) => {
            const day = `${selected}-${String(i + 1).padStart(2, "0")}`;
            const cov = data.demo
              ? leaveCoverage(data.rows, day)
              : live.data?.find((r) => r.day === day);
            return (
              <button
                key={day}
                className={`calendar-day ${cov?.ultrasound ? "ultrasound-day" : ""}`}
                onClick={() => onDate(day)}
              >
                <strong>{i + 1}</strong>
                <span>{cov?.ultrasound ? "Ultrassom" : "Atendimento regular"}</span>
                <small>{cov ? `${cov.remaining} na recepção` : "Carregando…"}</small>
                <em>{cov?.available ? "Folga disponível" : "Verifique cobertura"}</em>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}
function AvailableAgenda({ onRequest }: { onRequest: () => void }) {
  const data = useClinic();
  const [doctor, setDoctor] = useState(""),
    [day, setDay] = useState(today());
  const slots = useQuery({
    queryKey: ["slots", doctor, day],
    enabled: !data.demo && Boolean(doctor),
    queryFn: async () => {
      const { data: result, error } = await supabase.rpc("clinic_available_slots", { doctor, day });
      if (error) throw new Error("Não foi possível consultar horários.");
      return result as unknown as Array<{ slot: string; service: string }>;
    },
  });
  const demoSlots = data.rows.doctor_schedules
    .filter((r) => r["doctor_id"] === doctor && scheduleMatches(r, day))
    .flatMap((s) => {
      const start = String(s["start_time"]).split(":").map(Number),
        end = String(s["end_time"]).split(":").map(Number);
      const result: Array<{ slot: string; service: string }> = [];
      for (
        let m = (start[0] ?? 0) * 60 + (start[1] ?? 0);
        m + Number(s["slot_duration_minutes"]) <= (end[0] ?? 0) * 60 + (end[1] ?? 0);
        m += Number(s["slot_duration_minutes"])
      ) {
        const time = `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
        if (
          !data.rows.appointments.some(
            (a) =>
              a["doctor_id"] === doctor &&
              a["scheduled_date"] === day &&
              String(a["scheduled_time"]).slice(0, 5) === time &&
              a["status"] !== "Cancelado",
          )
        )
          result.push({ slot: time, service: String(s["service_type"]) });
      }
      return result;
    });
  return (
    <section className="panel available-agenda">
      <div className="panel-header">
        <div>
          <h2>Agenda dos médicos e horários livres</h2>
          <p>Selecione o médico e o dia para consultar os atendimentos.</p>
        </div>
      </div>
      <div className="module-filters">
        <Select value={doctor} onValueChange={setDoctor}>
          <SelectTrigger aria-label="Consultar médico">
            <SelectValue placeholder="Selecione o médico" />
          </SelectTrigger>
          <SelectContent>
            {data.rows.doctors
              .filter((d) => d["active"])
              .map((d) => (
                <SelectItem key={d.id} value={d.id}>
                  {String(d["full_name"])} · {String(d["specialty"])}
                </SelectItem>
              ))}
          </SelectContent>
        </Select>
        <Input
          aria-label="Dia dos horários livres"
          type="date"
          value={day}
          onChange={(e) => setDay(e.target.value)}
        />
        {canWrite("agenda", data.role) && (
          <Button onClick={onRequest}>Solicitar agendamento</Button>
        )}
      </div>
      {doctor && (
        <div className="slot-list">
          {(data.demo ? demoSlots : (slots.data ?? [])).map((s) => (
            <span className="slot" key={s.slot + s.service}>
              {s.slot.slice(0, 5)} · {s.service}
            </span>
          ))}
          {!data.demo && slots.isPending ? (
            <p>Consultando horários…</p>
          ) : slots.isError ? (
            <p role="alert">Não foi possível consultar os horários.</p>
          ) : !(data.demo ? demoSlots : (slots.data ?? [])).length ? (
            <p>Não há horários livres neste dia.</p>
          ) : null}
        </div>
      )}
    </section>
  );
}
