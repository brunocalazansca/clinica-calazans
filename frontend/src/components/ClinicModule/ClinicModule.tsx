import { lazy, Suspense, useEffect, useMemo, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  AlertTriangle,
  CalendarDays,
  Check,
  CheckCircle2,
  Clock3,
  Download,
  Eye,
  FileText,
  Filter,
  KeyRound,
  Loader2,
  Pencil,
  Plus,
  Printer,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  X,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/Button/Button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/Dialog/Dialog";
import { Input } from "@/components/Input/Input";
import { Label } from "@/components/Label/Label";
import { DateInput } from "@/components/DateInput/DateInput";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/Popover/Popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/Select/Select";
import { Tabs, TabsList, TabsTrigger } from "@/components/Tabs/Tabs";
import { Person } from "@/components/Person/Person";
import { ConfirmDialog } from "@/components/ConfirmDialog/ConfirmDialog";
import {
  DataTable,
  type DataColumn,
  type RowMenuAction,
} from "@/components/DataTable/DataTable";
import { DetailSheet } from "@/components/DetailSheet/DetailSheet";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton/LoadingSkeleton";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { StatusBadge } from "@/components/StatusBadge/StatusBadge";
import { ClockDisplay } from "@/components/ClockDisplay/ClockDisplay";
import { ExamPendingReleasePanel } from "@/components/ExamPendingReleasePanel/ExamPendingReleasePanel";
import {
  PatientPortalCredentialsDialog,
  type PatientPortalCredentialsInfo,
} from "@/components/PatientPortalCredentialsDialog/PatientPortalCredentialsDialog";
import {
  examRequestProtocolPdf,
  patientPortalProtocolPdf,
  type ExamRequestProtocolInput,
} from "@/lib/clinic-pdf";
import {
  invalidateClinicTable,
  resolveName,
  STATIC_CATALOG_STALE_TIME,
  useClinic,
  useLookupTable,
} from "@/lib/clinic-query";
import { formatDateBr, formatDateTimeBr, formatMonthBr } from "@/lib/date";
import { useDebounce } from "@/hooks/useDebounce";
import { getRoleLabel, hasCapability } from "@/lib/permissions";
import {
  canWrite,
  hours,
  leaveCoverage,
  modules,
  money,
  scheduleMatches,
  today,
  totals,
  type ClinicData,
  type Row,
} from "@/lib/clinic";
import {
  deleteClinicRecord,
  getAvailableSlots,
  getClinicMetrics,
  getExamFileUrl,
  getExamProtocolRecord,
  getLeaveCalendar,
  getModuleRecords,
  punchClock,
  resetPatientPortalPassword,
  saveClinicRecord,
  updateUserStatus,
  uploadExamResultFile,
} from "@/lib/api";
import { maskCpfPreview } from "@/lib/masks";
import { clinicalDemoStore } from "@/services/clinicalDemoStore";
import { cn } from "@/lib/utils";
import styles from "./ClinicModule.module.scss";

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

const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
const FINANCE_TABS = ["financeiro", "caixa", "procedimentos"] as const;
const TEAM_TIME_TABS = ["ponto", "horas", "folgas"] as const;
const DOCTOR_TABS = ["medicos", "horarios"] as const;
const STATIC_CATALOG_TABLES = new Set(["exam_catalog", "doctors", "doctor_schedules"]);

const RecordForm = lazy(() =>
  import("@/components/RecordForm/RecordForm").then((m) => ({ default: m.RecordForm })),
);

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
    <div className={styles.choiceField}>
      <span className={styles.choiceLabel}>{label}</span>
      <Select value={value || "all"} onValueChange={(v) => onChange(v === "all" ? "" : v)}>
        <SelectTrigger aria-label={label} className={styles.choiceTrigger}>
          <SelectValue placeholder={label} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="all">Todos</SelectItem>
          {options.map((v) => (
            <SelectItem key={v} value={v}>
              {v}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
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
  const data = useClinic();
  const query = useQueryClient();
  const navigate = useNavigate();

  const info = modules.find((m) => m.slug === slug)!;
  const table = info.table;

  const [form, setForm] = useState<string | null>(null);
  const [record, setRecord] = useState<Row | undefined>();
  const [formInitial, setFormInitial] = useState<
    Record<string, string | number | boolean | null> | undefined
  >();
  const [detailRow, setDetailRow] = useState<Row | null>(null);
  const [deleting, setDeleting] = useState<Row | null>(null);
  const [rejecting, setRejecting] = useState<Row | null>(null);
  const [togglingUser, setTogglingUser] = useState<Row | null>(null);
  const [portalCredentials, setPortalCredentials] =
    useState<PatientPortalCredentialsInfo | null>(null);
  const [examProtocolModal, setExamProtocolModal] =
    useState<ExamRequestProtocolInput | null>(null);
  const [printingExamProtocol, setPrintingExamProtocol] = useState(false);
  const [examTab, setExamTab] = useState<"solicitacoes" | "lancar">("solicitacoes");
  const [pendingFocusPatientId, setPendingFocusPatientId] = useState<string | null>(null);
  const [examUploadTarget, setExamUploadTarget] = useState<Row | null>(null);
  const [examUploadFile, setExamUploadFile] = useState<File | null>(null);
  const [uploadingExamFile, setUploadingExamFile] = useState(false);
  const [resettingPortalId, setResettingPortalId] = useState<string | null>(null);
  const [busyRowId, setBusyRowId] = useState<string | null>(null);
  const [deletingBusy, setDeletingBusy] = useState(false);
  const [showAgendaSlots, setShowAgendaSlots] = useState(false);
  const [searchInput, setSearchInput] = useState(filters.q ?? "");
  const debouncedSearch = useDebounce(searchInput, 350);

  useEffect(() => {
    setSearchInput(filters.q ?? "");
  }, [filters.q, slug]);

  useEffect(() => {
    const currentQ = filters.q ?? "";
    if (debouncedSearch === searchInput && debouncedSearch !== currentQ) {
      onFilter({ q: debouncedSearch, page: 1 });
    }
  }, [debouncedSearch, searchInput, filters.q, onFilter]);

  useEffect(() => {
    if (slug !== "resultados") {
      setExamTab("solicitacoes");
      setPendingFocusPatientId(null);
    }
  }, [slug]);

  const canReleaseExamResults =
    data.role === "admin" || data.role === "recepcao" || data.role === "medico";

  const pendingExamsQuery = useQuery({
    queryKey: ["records", "exam_results", "pending-queue"],
    enabled: slug === "resultados" && canReleaseExamResults && !data.demo,
    queryFn: () =>
      getModuleRecords({
        table: "exam_results",
        page: 1,
        status: "Em análise,Realizado",
        size: 100,
      }),
  });

  const pendingExamRows = useMemo(
    () =>
      slug === "resultados"
        ? data.demo
          ? data.rows.exam_results.filter(
              (r) => r["status"] === "Em análise" || r["status"] === "Realizado",
            )
          : (pendingExamsQuery.data?.rows ?? [])
        : [],
    [slug, data.demo, data.rows.exam_results, pendingExamsQuery.data],
  );

  const pendingLabExamCount = useMemo(
    () =>
      pendingExamRows.filter((r) => String(r["category"] ?? "") === "Laboratorial").length,
    [pendingExamRows],
  );

  async function handleQuickExamUpload() {
    if (!examUploadTarget || !examUploadFile) {
      toast.error("Selecione um arquivo PDF, JPG ou PNG antes de enviar.");
      return;
    }
    if (!["application/pdf", "image/jpeg", "image/png"].includes(examUploadFile.type)) {
      toast.error("Formato inválido. Selecione um arquivo PDF, JPG ou PNG.");
      return;
    }
    if (examUploadFile.size > 10 * 1024 * 1024) {
      toast.error("O arquivo excede o limite de 10 MB.");
      return;
    }

    setUploadingExamFile(true);
    try {
      const isLab = examUploadTarget["category"] === "Laboratorial";
      const nextStatus = isLab ? "Entregue" : "Disponível";

      if (data.demo) {
        const nowIso = new Date().toISOString();
        query.setQueryData<ClinicData>(["clinic"], (old) =>
          old
            ? {
                ...old,
                rows: {
                  ...old.rows,
                  exam_results: old.rows.exam_results.map((r) =>
                    r.id === examUploadTarget.id
                      ? {
                          ...r,
                          status: nextStatus,
                          has_file: true,
                          file_name: examUploadFile.name,
                          file_path: `demo/${examUploadFile.name}`,
                          released_at: r["released_at"] ?? nowIso,
                          ...(isLab ? { delivered_at: r["delivered_at"] ?? nowIso } : {}),
                        }
                      : r,
                  ),
                },
              }
            : old,
        );
      } else {
        await uploadExamResultFile(examUploadTarget.id, examUploadFile);
        invalidateClinicTable(query, "exam_results");
        void query.invalidateQueries({ queryKey: ["clinical-queue"] });
        void query.invalidateQueries({ queryKey: ["queue"] });
        void query.invalidateQueries({ queryKey: ["dashboard"] });
      }

      toast.success(
        `Arquivo de "${String(examUploadTarget["title"])}" enviado com status "${nextStatus}".`,
      );
      setExamUploadTarget(null);
      setExamUploadFile(null);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível enviar o arquivo do exame.");
    } finally {
      setUploadingExamFile(false);
    }
  }

  function buildExamProtocolFromRow(row: Row): ExamRequestProtocolInput {
    const pid = String(row["patient_id"] ?? "");
    const did = String(row["doctor_id"] ?? "");
    const cachedPatient = data.rows.patients.find((p) => p.id === pid);
    return {
      patientName: String(
        row["patient_name"] ?? cachedPatient?.["full_name"] ?? resolveName(data, "patients", pid),
      ),
      patientCpf: row["patient_cpf"]
        ? String(row["patient_cpf"])
        : cachedPatient?.["cpf"]
          ? String(cachedPatient["cpf"])
          : null,
      patientUsername: row["patient_username"]
        ? String(row["patient_username"])
        : cachedPatient?.["username"]
          ? String(cachedPatient["username"])
          : null,
      patientPassword: row["patient_portal_password"]
        ? String(row["patient_portal_password"])
        : null,
      examTitle: String(row["title"] ?? "Exame"),
      category: String(row["category"] ?? "Laboratorial"),
      examDate: String(row["exam_date"] ?? today()),
      doctorName: row["doctor_name"]
        ? String(row["doctor_name"])
        : did
          ? String(resolveName(data, "doctors", did) ?? "") || null
          : null,
      status: String(row["status"] ?? "Em análise"),
      notes: row["notes"] ? String(row["notes"]) : null,
    };
  }

  const canManagePatientPortal = data.role === "admin" || data.role === "recepcao";

  async function handlePrintExamProtocol(row: Row) {
    try {
      let targetRow = row;
      if (!data.demo && canManagePatientPortal && !row["patient_portal_password"] && row.id) {
        targetRow = await getExamProtocolRecord(row.id);
      }
      await examRequestProtocolPdf(buildExamProtocolFromRow(targetRow));
      toast.success("Protocolo de exame gerado em PDF.");
    } catch (e) {
      toast.error(
        e instanceof Error ? e.message : "Não foi possível gerar o protocolo do exame.",
      );
    }
  }

  async function handleResetPortalPassword(patientRow: Row) {
    setResettingPortalId(patientRow.id);
    try {
      let creds: { username: string; password: string };
      if (data.demo) {
        const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        let password = "";
        for (let i = 0; i < 8; i++) {
          password += alphabet[Math.floor(Math.random() * alphabet.length)];
        }
        const rawName = String(patientRow["full_name"] ?? "paciente")
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase()
          .split(/\s+/)
          .map((p) => p.replace(/[^a-z0-9]/g, ""))
          .filter(Boolean);
        const fallbackUsername =
          rawName.length > 1 ? `${rawName[0]}.${rawName[rawName.length - 1]}` : (rawName[0] ?? "paciente");
        creds = {
          username: String(patientRow["username"] || fallbackUsername),
          password,
        };
      } else {
        creds = await resetPatientPortalPassword(patientRow.id);
        invalidateClinicTable(query, "patients");
      }

      if (detailRow && detailRow.id === patientRow.id) {
        setDetailRow({ ...detailRow, username: creds.username });
      }

      setPortalCredentials({
        patientName: String(patientRow["full_name"] ?? "Paciente"),
        patientCpf: patientRow["cpf"] ? String(patientRow["cpf"]) : null,
        username: creds.username,
        password: creds.password,
        isReset: true,
      });
      toast.success("Nova senha do portal gerada com sucesso.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar nova senha do portal.");
    } finally {
      setResettingPortalId(null);
    }
  }

  const page = Math.max(1, filters.page ?? 1);
  const date = filters.date ?? (["financeiro", "caixa", "agenda"].includes(slug) ? today() : "");
  const month =
    filters.month ?? (["ponto", "horas", "folgas", "vales"].includes(slug) ? today().slice(0, 7) : "");

  const excludeStatus = slug === "resultados" ? "Realizado" : "";
  const key = ["records", table, { ...filters, date, month, page, exclude_status: excludeStatus }];
  const isStaticCatalog = STATIC_CATALOG_TABLES.has(table);
  const list = useQuery({
    queryKey: key,
    queryFn: () =>
      getModuleRecords({
        table,
        page,
        q: filters.q ?? "",
        date,
        month,
        status: filters.status ?? "",
        ...(excludeStatus ? { exclude_status: excludeStatus } : {}),
        category: filters.category ?? "",
        payment: filters.payment ?? "",
        employee: filters.employee ?? "",
        size: 25,
      }),
    enabled: !data.demo,
    placeholderData: keepPreviousData,
    ...(isStaticCatalog ? { staleTime: STATIC_CATALOG_STALE_TIME } : {}),
  });

  const metricScope =
    slug === "financeiro" || slug === "caixa"
      ? "finance"
      : slug === "horas"
        ? "balances"
        : slug === "vales"
          ? "advances"
          : null;

  const metrics = useQuery({
    queryKey: ["metrics", metricScope, date, month],
    enabled: !data.demo && metricScope !== null,
    queryFn: () => getClinicMetrics(date || (month ? month + "-01" : today()), metricScope ?? "all"),
  });

  const canManageEmployees = hasCapability(data.role, "canManageEmployees");
  const needsEmployees = ["ponto", "horas", "folgas", "vales"].includes(slug);
  const employeeLookup = useLookupTable("employees", needsEmployees && canManageEmployees);
  const portalPatients = useLookupTable("patients", slug === "portal" && data.role === "paciente");

  const finance =
    metrics.data?.finance ?? data.metrics?.finance ?? data.rows.financial_transactions;
  const activeDay = date || today();
  const daily = useMemo(
    () => finance.filter((r) => r["transaction_date"] === activeDay),
    [finance, activeDay],
  );
  const summary = useMemo(() => totals(daily), [daily]);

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
          String(
            r["full_name"] ??
              r["name"] ??
              r["title"] ??
              r["patient_name"] ??
              r["employee_name"] ??
              "",
          )
            .toLowerCase()
            .includes(filters.q.toLowerCase())) &&
        (!filters.status || r["status"] === filters.status) &&
        !(slug === "usuarios" && r["role"] === "paciente") &&
        !(slug === "resultados" && r["status"] === "Realizado") &&
        !(slug === "portal" && (r["status"] === "Em análise" || r["status"] === "Aguardando")) &&
        (!filters.category ||
          r["category"] === filters.category ||
          r["financial_category"] === filters.category ||
          (filters.category === "Ultrassonografia" && r["category"] === "Ultrassom")) &&
        (!filters.payment || r["payment_method"] === filters.payment) &&
        (!filters.employee || r["employee_id"] === filters.employee)
      );
    });

  const rows = data.demo ? demoRows.slice((page - 1) * 25, page * 25) : (list.data?.rows ?? []);
  const count = data.demo ? demoRows.length : (list.data?.count ?? 0);

  function refresh() {
    invalidateClinicTable(query, table);
  }

  function openNewForm(
    targetSlug: string,
    prefill?: Record<string, string | number | boolean | null>,
  ) {
    setRecord(undefined);
    setFormInitial(prefill);
    setForm(targetSlug);
  }

  const update = useMutation({
    mutationFn: async ({ r, status }: { r: Row; status: string }) => {
      if (data.demo) {
        if (slug === "folgas" && status === "Aprovado") {
          const cov = leaveCoverage(data.rows, String(r["off_date"]));
          if (cov.ultrasound && cov.remaining <= 1) {
            throw new Error(
              "Não é possível liberar folga neste dia pois há Ultrassom agendado e apenas 1 funcionária escalada.",
            );
          }
          if (r["deduct_from_overtime"]) {
            const balance =
              data.rows.time_entries
                .filter((t) => t["employee_id"] === r["employee_id"])
                .reduce((n, t) => n + Number(t["overtime_minutes"]), 0) -
              data.rows.employee_days_off
                .filter((t) => t["employee_id"] === r["employee_id"] && t["status"] === "Aprovado")
                .reduce((n, t) => n + Number(t["hours_deducted"]) * 60, 0);
            if (balance < 480) {
              throw new Error("Saldo insuficiente no banco de horas para abater 8h de folga.");
            }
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
        return status;
      }
      await saveClinicRecord({ table, id: r.id, values: { status } });
      return status;
    },
    onSuccess: (status) => {
      if (!data.demo) refresh();
      setRejecting(null);
      toast.success(`Status atualizado para "${status}".`);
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
        if (!r || r[kind] || (index > 0 && !r[kinds[index - 1] ?? ""])) {
          throw new Error("Respeite a sequência das marcações de ponto.");
        }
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
        return kind;
      }
      await punchClock(kind);
      return kind;
    },
    onSuccess: () => {
      if (!data.demo) refresh();
      toast.success("Ponto registrado com sucesso.");
    },
    onError: (e) => toast.error(e.message),
  });

  async function confirmDelete() {
    if (!deleting) return;
    setDeletingBusy(true);
    try {
      if (data.demo) {
        if (table === "exam_results") {
          const linked = data.rows.financial_transactions.filter(
            (t) => t["exam_result_id"] === deleting.id,
          );
          if (
            linked.some((t) =>
              data.rows.cash_closings.some((c) => c["closing_date"] === t["transaction_date"]),
            )
          ) {
            throw new Error(
              "Não é possível excluir este exame pois o caixa da data do recebimento já foi fechado.",
            );
          }
          query.setQueryData(["clinic"], {
            ...data,
            rows: {
              ...data.rows,
              exam_results: data.rows.exam_results.filter((r) => r.id !== deleting.id),
              financial_transactions: data.rows.financial_transactions.filter(
                (t) => t["exam_result_id"] !== deleting.id,
              ),
            },
          });
          for (let i = clinicalDemoStore.queue.length - 1; i >= 0; i -= 1) {
            if (clinicalDemoStore.queue[i]?.exam_result_id === deleting.id) {
              clinicalDemoStore.queue.splice(i, 1);
            }
          }
          void query.invalidateQueries({ queryKey: ["clinical-queue"] });
          void query.invalidateQueries({ queryKey: ["queue"] });
        } else {
          query.setQueryData(["clinic"], {
            ...data,
            rows: { ...data.rows, [table]: data.rows[table].filter((r) => r.id !== deleting.id) },
          });
        }
      } else {
        await deleteClinicRecord({ table, id: deleting.id });
        refresh();
        if (table === "exam_results") {
          invalidateClinicTable(query, "financial_transactions");
          void query.invalidateQueries({ queryKey: ["clinical-queue"] });
          void query.invalidateQueries({ queryKey: ["queue"] });
          void query.invalidateQueries({ queryKey: ["dashboard"] });
        } else if (table === "user_roles") {
          invalidateClinicTable(query, "doctors");
          invalidateClinicTable(query, "employees");
          invalidateClinicTable(query, "patients");
        }
      }
      const successMsg =
        slug === "usuarios"
          ? "Usuário excluído com sucesso."
          : slug === "resultados"
            ? "Exame excluído com sucesso."
            : "Registro excluído com sucesso.";
      setDeleting(null);
      toast.success(successMsg);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível excluir o registro.");
    } finally {
      setDeletingBusy(false);
    }
  }

  async function downloadReport(r: Row) {
    setBusyRowId(r.id);
    try {
      let transactions: Row[] = [];
      if (data.demo) {
        transactions = data.rows.financial_transactions
          .filter((t) => t["transaction_date"] === r["closing_date"])
          .map((t) => ({
            ...t,
            patient_name: resolveName(data, "patients", t["patient_id"]),
            procedure_name:
              data.rows.exam_catalog.find((c) => c.id === t["exam_catalog_id"])?.["name"] ?? "—",
          }));
      } else {
        let p = 1;
        for (;;) {
          const result = await getModuleRecords({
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
          });
          transactions.push(...result.rows);
          if (transactions.length >= result.count) break;
          if (!result.rows.length) {
            throw new Error("Não foi possível carregar todos os recebimentos do dia.");
          }
          p++;
        }
      }
      const { cashPdf } = await import("@/lib/clinic-pdf");
      await cashPdf(r, transactions, data.demo);
      toast.success("Relatório PDF gerado com sucesso.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar o PDF.");
    } finally {
      setBusyRowId(null);
    }
  }

  async function examFile(r: Row, download: boolean) {
    if (data.demo) {
      toast.info("No ambiente de demonstração não há arquivo clínico anexado.");
      return;
    }
    if (!r["has_file"] && !r["file_path"]) {
      toast.error("Este exame ainda não possui arquivo anexado.");
      return;
    }
    setBusyRowId(r.id);
    try {
      const { url } = await getExamFileUrl(r.id, download);
      if (download) {
        window.location.assign(url);
      } else {
        const opened = window.open(url, "_blank", "noopener,noreferrer");
        if (!opened) window.location.assign(url);
      }
      refresh();
      toast.success(download ? "Download do laudo iniciado." : "Laudo aberto com segurança.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível abrir o laudo.");
    } finally {
      setBusyRowId(null);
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

  // =========================================================================
  // PATIENT PORTAL: Dedicated serene 2-block experience
  // =========================================================================
  if (slug === "portal") {
    return (
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className={styles.portalContainer}
      >
        <PageHeader
          title="Portal do Paciente"
          subtitle="Acesse e baixe seus laudos de exames liberados com segurança."
        />

        {!data.demo && data.role === "paciente" && !portalPatients.length && (
          <div className={styles.portalAlert}>
            Sua conta ainda não está vinculada a um cadastro de paciente. Solicite à recepção para
            vincular seus exames.
          </div>
        )}

        {/* Block 1: Meus Exames */}
        <section className={styles.portalSection}>
          <div className={styles.sectionHeader}>
            <div>
              <h2 className={styles.sectionTitle}>Meus Exames</h2>
              <p className={styles.sectionSub}>
                Laudos liberados ficam disponíveis para download privado imediato.
              </p>
            </div>
            <div className={styles.portalSearchWrap}>
              <Search className={styles.searchIcon} />
              <Input
                aria-label="Buscar meus exames"
                placeholder="Buscar por nome do exame…"
                className={styles.portalSearchInput}
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
          </div>

          {!data.demo && list.isPending ? (
            <LoadingSkeleton variant="cards" />
          ) : rows.length === 0 ? (
            <div className={styles.cardSurface}>
              <EmptyState
                icon={FileText}
                title="Nenhum exame disponível"
                description="Assim que seus resultados forem liberados pela clínica, aparecerão aqui."
              />
            </div>
          ) : (
            <div className={styles.examGrid}>
              {rows.map((r) => {
                const hasFile = Boolean(r["has_file"] || r["file_path"]);
                const isPerformedOnly = !hasFile;
                const isLoading = busyRowId === r.id;
                return (
                  <article key={r.id} className={styles.examCard}>
                    <div>
                      <div className={styles.examCardTop}>
                        {isPerformedOnly ? (
                          <span className={styles.performedLabel}>Realizado</span>
                        ) : (
                          <StatusBadge value={r["status"]} />
                        )}
                        <span className={styles.examDate}>{formatDateBr(r["exam_date"])}</span>
                      </div>
                      <h3 className={styles.examTitle}>{String(r["title"])}</h3>
                      <p className={styles.examMeta}>
                        {String(r["category"])} · {String(r["doctor_name"] ?? "Corpo clínico")}
                      </p>
                    </div>
                    {hasFile ? (
                      <div className={styles.examActions}>
                        <Button
                          className={styles.examPrimaryBtn}
                          disabled={isLoading}
                          onClick={() => {
                            void examFile(r, true);
                          }}
                        >
                          {isLoading ? (
                            <Loader2 className="h-4 w-4 animate-spin" />
                          ) : (
                            <Download className="h-4 w-4" />
                          )}
                          Baixar Laudo
                        </Button>
                        <Button
                          variant="outline"
                          disabled={isLoading}
                          onClick={() => {
                            void examFile(r, false);
                          }}
                        >
                          <Eye className="h-4 w-4" />
                          Visualizar
                        </Button>
                      </div>
                    ) : (
                      <p className={styles.performedPortalNote}>
                        Exame realizado e entregue presencialmente. Caso precise de cópia digital,
                        solicite na recepção.
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {form && (
          <Suspense fallback={null}>
            <RecordForm
              slug={form}
              initialValues={formInitial}
              onClose={() => {
                setForm(null);
                setFormInitial(undefined);
              }}
            />
          </Suspense>
        )}
      </motion.div>
    );
  }

  // =========================================================================
  // ESSENTIAL COLUMNS (Max 5–6 visible columns per table; secondary details in DetailSheet)
  // =========================================================================
  const columns = buildColumns(slug, data, {
    busyRowId,
    onOpenExam: (row, download) => {
      void examFile(row, download);
    },
  });

  // =========================================================================
  // DETAIL SHEET ITEMS (Progressive Disclosure for secondary fields)
  // =========================================================================
  const detailItems = detailRow ? buildDetailItems(slug, detailRow, data) : [];

  // Count active secondary filters inside Popover
  const secondaryFilterCount = [
    filters.status,
    filters.category,
    filters.payment,
    filters.employee,
  ].filter(Boolean).length;

  const hasSecondaryFilters = [
    "resultados",
    "financeiro",
    "agenda",
    "vales",
    "folgas",
    "ponto",
    "horas",
  ].includes(slug);

  const primaryActionLabel =
    slug === "resultados"
      ? "Novo exame"
      : slug === "financeiro"
        ? "Lançar recebimento"
        : info.action;

  const showFinanceTabs = (FINANCE_TABS as readonly string[]).includes(slug);
  const showTeamTimeTabs = (TEAM_TIME_TABS as readonly string[]).includes(slug);
  const showDoctorTabs = (DOCTOR_TABS as readonly string[]).includes(slug);

  return (
    <motion.div
      initial={{ opacity: 0, y: 6 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18 }}
      className={styles.container}
    >
      {/* Standardized Page Header */}
      <PageHeader
        title={
          showFinanceTabs
            ? "Financeiro e Caixa"
            : showTeamTimeTabs
              ? "Ponto, Horas e Folgas"
              : showDoctorTabs
                ? "Médicos e Horários"
                : info.label
        }
        subtitle={info.description}
        secondaryAction={
          slug === "agenda" ? (
            <Button variant="outline" onClick={() => setShowAgendaSlots(!showAgendaSlots)}>
              <CalendarDays className="h-4 w-4" />
              {showAgendaSlots ? "Ocultar horários livres" : "Horários livres"}
            </Button>
          ) : undefined
        }
        action={
          write && primaryActionLabel ? (
            <Button onClick={() => openNewForm(slug)}>
              <Plus className="h-4 w-4" />
              {primaryActionLabel}
            </Button>
          ) : undefined
        }
      />

      {/* Contextual Hub Tabs */}
      {slug === "resultados" && canReleaseExamResults && (
        <Tabs
          value={examTab}
          onValueChange={(next) => {
            setExamTab(next as "solicitacoes" | "lancar");
            if (next === "solicitacoes") setPendingFocusPatientId(null);
          }}
        >
          <TabsList className={styles.tabsList}>
            <TabsTrigger value="solicitacoes" className={styles.tabTrigger}>
              Solicitações / Exames
            </TabsTrigger>
            <TabsTrigger value="lancar" className={styles.tabTrigger}>
              <span>Anexar Resultados</span>
              {pendingLabExamCount > 0 && (
                <span className={styles.tabBadge}>{pendingLabExamCount}</span>
              )}
            </TabsTrigger>
          </TabsList>
        </Tabs>
      )}

      {showFinanceTabs && (
        <Tabs
          value={slug}
          onValueChange={(next) => {
            void navigate({ to: "/$module", params: { module: next } });
          }}
        >
          <TabsList className={styles.tabsList}>
            <TabsTrigger value="financeiro" className={styles.tabTrigger}>
              Lançamentos do Dia
            </TabsTrigger>
            <TabsTrigger value="caixa" className={styles.tabTrigger}>
              Fechamento de Caixa
            </TabsTrigger>
            <TabsTrigger value="procedimentos" className={styles.tabTrigger}>
              Catálogo de Exames
            </TabsTrigger>
          </TabsList>
        </Tabs>
      )}

      {showTeamTimeTabs && (
        <Tabs
          value={slug}
          onValueChange={(next) => {
            void navigate({ to: "/$module", params: { module: next } });
          }}
        >
          <TabsList className={styles.tabsList}>
            <TabsTrigger value="ponto" className={styles.tabTrigger}>
              Registro do Dia
            </TabsTrigger>
            <TabsTrigger value="horas" className={styles.tabTrigger}>
              Banco de Horas
            </TabsTrigger>
            <TabsTrigger value="folgas" className={styles.tabTrigger}>
              Escala de Folgas
            </TabsTrigger>
          </TabsList>
        </Tabs>
      )}

      {showDoctorTabs && (
        <Tabs
          value={slug}
          onValueChange={(next) => {
            void navigate({ to: "/$module", params: { module: next } });
          }}
        >
          <TabsList className={styles.tabsList}>
            <TabsTrigger value="medicos" className={styles.tabTrigger}>
              Corpo Clínico
            </TabsTrigger>
            <TabsTrigger value="horarios" className={styles.tabTrigger}>
              Grade de Horários
            </TabsTrigger>
          </TabsList>
        </Tabs>
      )}

      {/* Financeiro / Caixa Summary KPIs */}
      {["financeiro", "caixa"].includes(slug) && (
        <div className={styles.summaryStack}>
          <div className={styles.kpiThreeGrid}>
            {[
              { label: "Dinheiro ou PIX", value: summary.cash },
              { label: "Cartão", value: summary.card },
              { label: `Total · ${formatDateBr(date)}`, value: summary.all, highlight: true },
            ].map((item) => (
              <div key={item.label} className={styles.kpiCard}>
                <span className={styles.kpiLabel}>{item.label}</span>
                <strong
                  className={cn(styles.kpiValue, item.highlight && styles.kpiValuePrimary)}
                >
                  {money(item.value)}
                </strong>
              </div>
            ))}
          </div>

          <div className={styles.categoryStrip}>
            {["Laboratorial", "Clínico", "Ultrassonografia"].map((cat) => {
              const t = totals(
                daily.filter((r) =>
                  cat === "Ultrassonografia"
                    ? r["financial_category"] === "Ultrassonografia" ||
                      r["financial_category"] === "Imagem"
                    : r["financial_category"] === cat,
                ),
              );
              return (
                <div key={cat} className={styles.categoryTile}>
                  <div>
                    <strong className={styles.categoryName}>{cat}</strong>
                    <span className={styles.categorySub}>
                      Din {money(t.cash)} · Cartão {money(t.card)}
                    </span>
                  </div>
                  <strong className={styles.categoryTotal}>{money(t.all)}</strong>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Ponto: Centered Quick-Punch Card with Highlighted Next Step */}
      {slug === "ponto" && (
        <QuickPunchCard
          isPending={punchMutation.isPending}
          onPunch={(kind) => punchMutation.mutate(kind)}
        />
      )}

      {/* Banco de Horas: Employee Balances */}
      {slug === "horas" && (
        <div className={styles.balancesGrid}>
          {balances.map((e) => (
            <div key={String(e["id"])} className={styles.balanceCard}>
              <div className={styles.balanceInfo}>
                <span className={styles.balanceName}>{String(e["full_name"])}</span>
                <strong className={styles.balanceHours}>{hours(Number(e["minutes"]))}</strong>
              </div>
              <Button variant="outline" size="sm" asChild className={styles.shrinkBtn}>
                <Link
                  to="/$module"
                  params={{ module: "folgas" }}
                  search={{ employee: String(e["id"]) }}
                >
                  Abater 8h
                </Link>
              </Button>
            </div>
          ))}
        </div>
      )}

      {/* Vales: Monthly Summary KPIs + Clean Employee Breakdown */}
      {slug === "vales" && (
        <div className={styles.summaryStack}>
          <div className={styles.kpiThreeGrid}>
            {(["Pendente", "Aprovado", "Descontado na Folha"] as const).map((status) => (
              <div key={status} className={styles.kpiCard}>
                <div className={styles.valesHead}>
                  <span className={styles.kpiLabel}>{formatMonthBr(month)}</span>
                  <StatusBadge value={status} />
                </div>
                <strong className={styles.valesKpiValue}>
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

          {canManageEmployees && (
            <div className={styles.balancesGrid}>
              {employeeLookup.map((e) => {
                const paid = (metrics.data?.advances ?? data.rows.salary_advances)
                  .filter(
                    (r) =>
                      r["employee_id"] === e.id &&
                      ["Aprovado", "Descontado na Folha"].includes(String(r["status"])),
                  )
                  .reduce((n, r) => n + Number(r["amount"]), 0);
                const base = Number(e["base_salary"] ?? 0);
                return (
                  <div key={e.id} className={styles.employeeCard}>
                    <strong className={styles.categoryName}>{String(e["full_name"])}</strong>
                    <div className={styles.employeeMeta}>
                      <span>Vales: {money(paid)}</span>
                      <span>Salário base: {money(base)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Folgas: Coverage Calendar with Proactive Ultrasound Warning */}
      {slug === "folgas" && (
        <CoverageCalendar
          month={month}
          onDate={(d) => onFilter({ date: d, page: 1 })}
          onRequestForDate={(d) => openNewForm("folgas", { off_date: d })}
        />
      )}

      {/* Agenda: Optional Available Slots Panel */}
      {slug === "agenda" && showAgendaSlots && (
        <AvailableAgenda
          onSelectSlot={(slotInfo) => openNewForm("agenda", slotInfo)}
          onRequest={() => openNewForm("agenda")}
        />
      )}

      {/* Aba 2 do Módulo de Exames: Fila de Laudos Pendentes */}
      {slug === "resultados" && examTab === "lancar" && canReleaseExamResults ? (
        <ExamPendingReleasePanel
          pendingRows={pendingExamRows}
          loading={!data.demo && pendingExamsQuery.isPending}
          initialPatientId={pendingFocusPatientId}
          onDeleteExam={data.role === "admin" ? (exam) => setDeleting(exam) : undefined}
        />
      ) : (
      /* Main Clean Listing Card */
      <section className={styles.tablePanel}>
        {/* Compact Single-Row Filter Toolbar */}
        <div className={styles.filterBar}>
          <div className={styles.filterSearch}>
            <Search className={styles.searchIcon} />
            <Input
              aria-label="Buscar registros"
              placeholder="Buscar por nome, exame ou procedimento…"
              className={styles.filterSearchInput}
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>

          {["agenda", "resultados", "financeiro", "caixa", "folgas"].includes(slug) && (
            <DateInput
              aria-label="Filtrar por data"
              className={styles.dateInput}
              value={date}
              onChange={(nextDate) => onFilter({ date: nextDate, page: 1 })}
            />
          )}

          {["ponto", "horas", "folgas", "vales"].includes(slug) && (
            <Input
              type="month"
              aria-label="Filtrar por mês"
              className={styles.dateInput}
              value={month}
              onChange={(e) => onFilter({ month: e.target.value, date: "", page: 1 })}
            />
          )}

          {hasSecondaryFilters && (
            <Popover>
              <PopoverTrigger asChild>
                <Button variant="outline" size="sm" className={styles.filterBtn}>
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Filtros
                  {secondaryFilterCount > 0 && (
                    <span className={styles.filterBadge}>{secondaryFilterCount}</span>
                  )}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className={styles.popoverPanel}>
                <div className={styles.popoverBody}>
                  <div className={styles.popoverHead}>
                    <span className={styles.popoverTitle}>
                      <Filter className={styles.filterIcon} />
                      Filtros avançados
                    </span>
                    {secondaryFilterCount > 0 && (
                      <button
                        type="button"
                        className={styles.clearLink}
                        onClick={() =>
                          onFilter({
                            status: "",
                            category: "",
                            payment: "",
                            employee: "",
                            page: 1,
                          })
                        }
                      >
                        Limpar
                      </button>
                    )}
                  </div>

                  {["resultados", "financeiro"].includes(slug) && (
                    <Choice
                      label="Categoria"
                      value={filters.category ?? ""}
                      options={["Laboratorial", "Clínico", "Ultrassonografia"]}
                      onChange={(v) => onFilter({ category: v, page: 1 })}
                    />
                  )}

                  {slug === "financeiro" && (
                    <Choice
                      label="Forma de pagamento"
                      value={filters.payment ?? ""}
                      options={["Dinheiro", "Cartão"]}
                      onChange={(v) => onFilter({ payment: v, page: 1 })}
                    />
                  )}

                  {["resultados", "agenda", "vales", "folgas"].includes(slug) && (
                    <Choice
                      label="Status"
                      value={filters.status ?? ""}
                      options={
                        slug === "resultados"
                          ? ["Em análise", "Entregue", "Aguardando", "Disponível"]
                          : slug === "agenda"
                            ? ["Solicitado", "Confirmado", "Em atendimento", "Concluído", "Cancelado"]
                            : slug === "vales"
                              ? ["Pendente", "Aprovado", "Recusado", "Descontado na Folha"]
                              : ["Pendente", "Aprovado", "Recusado"]
                      }
                      onChange={(v) => onFilter({ status: v, page: 1 })}
                    />
                  )}

                  {["ponto", "horas", "folgas", "vales"].includes(slug) && canManageEmployees && (
                    <div className={styles.choiceField}>
                      <span className={styles.choiceLabel}>Funcionário</span>
                      <Select
                        value={filters.employee || "all"}
                        onValueChange={(v) => onFilter({ employee: v === "all" ? "" : v, page: 1 })}
                      >
                        <SelectTrigger aria-label="Filtrar funcionário" className={styles.choiceTrigger}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="all">Todos os funcionários</SelectItem>
                          {employeeLookup.map((e) => (
                            <SelectItem key={e.id} value={e.id}>
                              {String(e["full_name"])}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              </PopoverContent>
            </Popover>
          )}

          {(filters.q || secondaryFilterCount > 0) && (
            <Button
              variant="ghost"
              size="sm"
              className={styles.clearFilterBtn}
              onClick={() =>
                onFilter({
                  q: "",
                  status: "",
                  category: "",
                  payment: "",
                  employee: "",
                  page: 1,
                })
              }
            >
              <X className="h-3.5 w-3.5" />
              Limpar
            </Button>
          )}
        </div>

        {/* Clean DataTable */}
        {list.isError ? (
          <EmptyState
            icon={AlertTriangle}
            title="Não foi possível carregar os registros"
            description="Verifique sua conexão com o servidor e tente novamente."
            action={
              <Button
                variant="outline"
                size="sm"
                onClick={() => {
                  void list.refetch();
                }}
              >
                Tentar novamente
              </Button>
            }
          />
        ) : (
          <DataTable
            rows={rows}
            columns={columns}
            loading={!data.demo && list.isPending}
            primaryAction={(r) => {
              if (slug === "resultados") {
                if (r["status"] === "Em análise" && canReleaseExamResults) {
                  return (
                    <Button
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        setPendingFocusPatientId(String(r["patient_id"] ?? ""));
                        setExamTab("lancar");
                      }}
                    >
                      <Upload className="h-3.5 w-3.5" />
                      Lançar laudo
                    </Button>
                  );
                }
                return null;
              }
              if (slug === "caixa") {
                const isBusy = busyRowId === r.id;
                return (
                  <Button
                    size="xs"
                    variant="outline"
                    disabled={isBusy}
                    onClick={() => {
                      void downloadReport(r);
                    }}
                  >
                    {isBusy ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Download className="h-3.5 w-3.5" />
                    )}
                    PDF
                  </Button>
                );
              }
              if (
                ["vales", "folgas"].includes(slug) &&
                data.role === "admin" &&
                r["status"] === "Pendente"
              ) {
                return (
                  <Button
                    size="xs"
                    disabled={update.isPending}
                    onClick={() => update.mutate({ r, status: "Aprovado" })}
                  >
                    <Check className="h-3.5 w-3.5" />
                    Aprovar
                  </Button>
                );
              }
              return null;
            }}
            menuActions={(r) => {
              const actions: RowMenuAction<Row>[] = [
                {
                  label: "Ver detalhes",
                  icon: Eye,
                  onClick: (row) => setDetailRow(row),
                },
              ];

              if (editable) {
                actions.push({
                  label: "Editar",
                  icon: Pencil,
                  onClick: (row) => {
                    setRecord(row);
                    setFormInitial(undefined);
                    setForm(slug);
                  },
                });
              }

              if (slug === "pacientes" && canManagePatientPortal) {
                actions.push({
                  label: "Gerar nova senha do portal",
                  icon: KeyRound,
                  disabled: resettingPortalId === r.id,
                  onClick: (row) => {
                    void handleResetPortalPassword(row);
                  },
                });
              }

              if (slug === "resultados") {
                const hasAttachedFile = Boolean(r["has_file"] || r["file_path"]);
                actions.push({
                  label: "Imprimir protocolo",
                  icon: Printer,
                  onClick: (row) => {
                    void handlePrintExamProtocol(row);
                  },
                });
                if (r["status"] === "Em análise" && canReleaseExamResults) {
                  actions.push({
                    label: "Lançar laudo",
                    icon: Upload,
                    onClick: (row) => {
                      setPendingFocusPatientId(String(row["patient_id"] ?? ""));
                      setExamTab("lancar");
                    },
                  });
                }
                if (!hasAttachedFile && r["status"] !== "Em análise" && canReleaseExamResults) {
                  actions.push({
                    label: "Enviar arquivo",
                    icon: Upload,
                    onClick: (row) => {
                      setExamUploadFile(null);
                      setExamUploadTarget(row);
                    },
                  });
                }
                if (hasAttachedFile) {
                  actions.push({
                    label: "Visualizar laudo",
                    icon: Eye,
                    onClick: (row) => {
                      void examFile(row, false);
                    },
                  });
                  actions.push({
                    label: "Baixar laudo",
                    icon: Download,
                    onClick: (row) => {
                      void examFile(row, true);
                    },
                  });
                  if (canReleaseExamResults) {
                    actions.push({
                      label: "Substituir arquivo",
                      icon: Upload,
                      onClick: (row) => {
                        setExamUploadFile(null);
                        setExamUploadTarget(row);
                      },
                    });
                  }
                }
              }

              if (
                ["vales", "folgas"].includes(slug) &&
                data.role === "admin" &&
                r["status"] === "Pendente"
              ) {
                actions.push({
                  label: "Recusar solicitação",
                  icon: XCircle,
                  destructive: true,
                  separatorBefore: true,
                  onClick: (row) => setRejecting(row),
                });
              }

              if (slug === "vales" && data.role === "admin" && r["status"] === "Aprovado") {
                actions.push({
                  label: "Marcar descontado na folha",
                  icon: CheckCircle2,
                  disabled: update.isPending,
                  onClick: (row) => update.mutate({ r: row, status: "Descontado na Folha" }),
                });
              }

              if (slug === "usuarios" && data.role === "admin") {
                const isUserActive = r["active"] !== false;
                const isSelf = String(r.id) === data.userId;

                actions.push({
                  label: isUserActive ? "Desativar acesso" : "Reativar acesso",
                  icon: isUserActive ? UserX : UserCheck,
                  destructive: isUserActive,
                  separatorBefore: true,
                  disabled: busyRowId === r.id,
                  onClick: (row) => {
                    if (isUserActive) {
                      setTogglingUser(row);
                    } else {
                      setBusyRowId(row.id);
                      void updateUserStatus(row.id, true)
                        .then(() => {
                          invalidateClinicTable(query, "user_roles");
                          toast.success("Acesso do usuário reativado.");
                        })
                        .catch((e) =>
                          toast.error(
                            e instanceof Error ? e.message : "Não foi possível reativar.",
                          ),
                        )
                        .finally(() => setBusyRowId(null));
                    }
                  },
                });

                actions.push({
                  label: "Excluir usuário",
                  icon: Trash2,
                  destructive: true,
                  disabled: isSelf || busyRowId === r.id,
                  onClick: (row) => setDeleting(row),
                });
              }

              if (
                data.role === "admin" &&
                [
                  "pacientes",
                  "medicos",
                  "funcionarios",
                  "procedimentos",
                  "horarios",
                  "agenda",
                  "resultados",
                ].includes(slug)
              ) {
                actions.push({
                  label: slug === "resultados" ? "Excluir exame" : "Excluir registro",
                  icon: Trash2,
                  destructive: true,
                  separatorBefore: true,
                  onClick: (row) => setDeleting(row),
                });
              }

              return actions;
            }}
            empty={
              <EmptyState
                icon={FileText}
                title="Nenhum registro encontrado"
                description="Ajuste os filtros ou cadastre o primeiro item nesta tela."
                action={
                  write && primaryActionLabel ? (
                    <Button size="sm" onClick={() => openNewForm(slug)}>
                      <Plus className="h-4 w-4" />
                      {primaryActionLabel}
                    </Button>
                  ) : undefined
                }
              />
            }
            footer={
              <>
                <span>
                  {count} registro(s) · Página {page}
                </span>
                <div className={styles.pagination}>
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={page <= 1}
                    onClick={() => onFilter({ page: page - 1 })}
                  >
                    Anterior
                  </Button>
                  <Button
                    variant="outline"
                    size="xs"
                    disabled={page * 25 >= count}
                    onClick={() => onFilter({ page: page + 1 })}
                  >
                    Próxima
                  </Button>
                </div>
              </>
            }
          />
        )}
      </section>
      )}

      {/* Create / Edit Sheet */}
      {form && (
        <Suspense fallback={null}>
          <RecordForm
            slug={form}
            initialValues={formInitial}
            onPatientCreated={(creds) => setPortalCredentials(creds)}
            onExamCreated={(protocol) => setExamProtocolModal(protocol)}
            onClose={() => {
              setForm(null);
              setRecord(undefined);
              setFormInitial(undefined);
            }}
            {...(record ? { record } : {})}
          />
        </Suspense>
      )}

      {/* Row Details Side Sheet (Progressive Disclosure) */}
      <DetailSheet
        open={Boolean(detailRow)}
        onOpenChange={(v) => !v && setDetailRow(null)}
        title={info.label}
        subtitle="Detalhes completos do registro selecionado"
        items={detailItems}
        footer={
          detailRow &&
          (editable ||
            (slug === "pacientes" && canManagePatientPortal) ||
            slug === "resultados") ? (
            <>
              {slug === "resultados" && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void handlePrintExamProtocol(detailRow);
                  }}
                >
                  <Printer className="h-3.5 w-3.5" />
                  Imprimir protocolo
                </Button>
              )}
              {slug === "pacientes" && canManagePatientPortal && Boolean(detailRow["username"]) && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    void patientPortalProtocolPdf({
                      patientName: String(detailRow["full_name"] ?? "Paciente"),
                      patientCpf: detailRow["cpf"] ? String(detailRow["cpf"]) : null,
                      username: String(detailRow["username"]),
                      password: null,
                    });
                    toast.success("Protocolo de acesso gerado em PDF.");
                  }}
                >
                  <Printer className="h-3.5 w-3.5" />
                  Protocolo
                </Button>
              )}
              {slug === "pacientes" && canManagePatientPortal && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={resettingPortalId === detailRow.id}
                  onClick={() => {
                    void handleResetPortalPassword(detailRow);
                  }}
                >
                  {resettingPortalId === detailRow.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <KeyRound className="h-3.5 w-3.5" />
                  )}
                  Gerar nova senha do portal
                </Button>
              )}
              {editable && (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    const target = detailRow;
                    setDetailRow(null);
                    setRecord(target);
                    setForm(slug);
                  }}
                >
                  <Pencil className="h-3.5 w-3.5" />
                  Editar
                </Button>
              )}
            </>
          ) : undefined
        }
      />

      {/* Patient Portal Credentials Modal (New Patient & Password Reset) */}
      <PatientPortalCredentialsDialog
        credentials={portalCredentials}
        onClose={() => setPortalCredentials(null)}
      />

      {/* Quick Upload / Replace Exam File Dialog (for Realizado -> Enviado or replacing file) */}
      <Dialog
        open={Boolean(examUploadTarget)}
        onOpenChange={(open) => {
          if (!open && !uploadingExamFile) {
            setExamUploadTarget(null);
            setExamUploadFile(null);
          }
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {examUploadTarget && (examUploadTarget["has_file"] || examUploadTarget["file_path"])
                ? "Substituir arquivo do laudo"
                : "Enviar arquivo do laudo"}
            </DialogTitle>
            <DialogDescription>
              {examUploadTarget && examUploadTarget["category"] === "Laboratorial"
                ? "Anexe o arquivo PDF, JPG ou PNG. O status será mantido/atualizado para Entregue no Portal do Paciente."
                : "Anexe o arquivo PDF, JPG ou PNG. O status será atualizado para Disponível e liberado no Portal do Paciente."}
            </DialogDescription>
          </DialogHeader>
          {examUploadTarget && (
            <div className={styles.quickUploadBody}>
              <div className={styles.quickUploadMeta}>
                <strong>{String(examUploadTarget["title"] ?? "Exame")}</strong>
                <span>
                  {String(examUploadTarget["patient_name"] ?? "Paciente")} ·{" "}
                  {String(examUploadTarget["category"] ?? "")}
                </span>
              </div>
              <div className={styles.choiceField}>
                <Label htmlFor="quick-exam-file">Arquivo do laudo (PDF, JPG ou PNG · até 10 MB)</Label>
                <Input
                  id="quick-exam-file"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png"
                  onChange={(e) => setExamUploadFile(e.target.files?.[0] ?? null)}
                />
              </div>
              <div className={styles.quickUploadActions}>
                <Button
                  type="button"
                  variant="outline"
                  disabled={uploadingExamFile}
                  onClick={() => {
                    setExamUploadTarget(null);
                    setExamUploadFile(null);
                  }}
                >
                  Cancelar
                </Button>
                <Button
                  type="button"
                  disabled={!examUploadFile || uploadingExamFile}
                  onClick={() => {
                    void handleQuickExamUpload();
                  }}
                >
                  {uploadingExamFile ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin" />
                      Enviando…
                    </>
                  ) : (
                    <>
                      <Upload className="h-4 w-4" />
                      {examUploadTarget["has_file"] || examUploadTarget["file_path"]
                        ? "Substituir arquivo"
                        : "Enviar arquivo"}
                    </>
                  )}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Post-Creation Exam Request Protocol Modal */}
      <Dialog
        open={Boolean(examProtocolModal)}
        onOpenChange={(open) => !open && setExamProtocolModal(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Exame cadastrado com sucesso
            </DialogTitle>
            <DialogDescription>
              Imprima o protocolo de exame para entregar ao paciente com as instruções e QR Code do
              Portal do Paciente.
            </DialogDescription>
          </DialogHeader>
          {examProtocolModal && (
            <div className={styles.protocolModalBody}>
              <div className={styles.protocolSummary}>
                <div className={styles.protocolRow}>
                  <span className={styles.protocolLabel}>Paciente</span>
                  <strong className={styles.protocolValue}>{examProtocolModal.patientName}</strong>
                </div>
                <div className={styles.protocolRow}>
                  <span className={styles.protocolLabel}>Exame</span>
                  <strong className={styles.protocolValue}>
                    {examProtocolModal.examTitle} · {examProtocolModal.category}
                  </strong>
                </div>
                <div className={styles.protocolRow}>
                  <span className={styles.protocolLabel}>Situação</span>
                  <StatusBadge value={examProtocolModal.status ?? "Em análise"} />
                </div>
              </div>
              <div className={styles.protocolActions}>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setExamProtocolModal(null)}
                >
                  Fechar
                </Button>
                <Button
                  type="button"
                  disabled={printingExamProtocol}
                  onClick={async () => {
                    setPrintingExamProtocol(true);
                    try {
                      await examRequestProtocolPdf(examProtocolModal);
                      toast.success("Protocolo de exame gerado em PDF.");
                    } catch (e) {
                      toast.error(
                        e instanceof Error ? e.message : "Não foi possível gerar o protocolo.",
                      );
                    } finally {
                      setPrintingExamProtocol(false);
                    }
                  }}
                >
                  {printingExamProtocol ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Printer className="h-4 w-4" />
                  )}
                  Imprimir Protocolo de Exame
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      {/* Destructive Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleting)}
        onOpenChange={(v) => !v && setDeleting(null)}
        title={
          slug === "usuarios"
            ? "Excluir usuário?"
            : slug === "resultados"
              ? "Excluir exame?"
              : "Excluir registro?"
        }
        description={
          slug === "usuarios"
            ? `Deseja excluir permanentemente o usuário ${String(deleting?.["full_name"] ?? deleting?.["name"] ?? "selecionado")}? O acesso será removido imediatamente e os registros históricos serão preservados.`
            : slug === "resultados"
              ? `Deseja excluir o exame "${String(deleting?.["title"] ?? "selecionado")}"? A entrada na fila, o arquivo anexado e o lançamento financeiro vinculado (caso o caixa do dia ainda esteja aberto) também serão removidos.`
              : "Esta ação não pode ser desfeita. Registros vinculados a outros dados serão preservados."
        }
        confirmLabel={
          slug === "usuarios"
            ? "Excluir usuário"
            : slug === "resultados"
              ? "Excluir exame"
              : "Excluir"
        }
        destructive
        loading={deletingBusy}
        onConfirm={() => {
          void confirmDelete();
        }}
      />

      {/* Critical Reject Confirmation (Vales / Folgas) */}
      <ConfirmDialog
        open={Boolean(rejecting)}
        onOpenChange={(v) => !v && setRejecting(null)}
        title={slug === "vales" ? "Recusar solicitação de vale?" : "Recusar solicitação de folga?"}
        description="O colaborador será informado do status Recusado nesta solicitação."
        confirmLabel="Confirmar recusa"
        destructive
        loading={update.isPending}
        onConfirm={() => {
          if (rejecting) update.mutate({ r: rejecting, status: "Recusado" });
        }}
      />

      {/* Deactivate User Confirmation */}
      <ConfirmDialog
        open={Boolean(togglingUser)}
        onOpenChange={(v) => !v && setTogglingUser(null)}
        title="Desativar acesso do usuário?"
        description={`Ao desativar ${String(togglingUser?.["full_name"] ?? togglingUser?.["name"] ?? "este usuário")}, todas as sessões ativas serão encerradas imediatamente e novos logins serão bloqueados.`}
        confirmLabel="Desativar acesso"
        destructive
        loading={Boolean(togglingUser && busyRowId === togglingUser.id)}
        onConfirm={async () => {
          if (!togglingUser) return;
          setBusyRowId(togglingUser.id);
          try {
            await updateUserStatus(togglingUser.id, false);
            invalidateClinicTable(query, "user_roles");
            toast.success("Acesso do usuário desativado e sessões revogadas.");
            setTogglingUser(null);
          } catch (e) {
            toast.error(e instanceof Error ? e.message : "Não foi possível desativar o acesso.");
          } finally {
            setBusyRowId(null);
          }
        }}
      />
    </motion.div>
  );
}

// =========================================================================
// CLEAN COLUMN DEFINITIONS (Max 5 essential columns per module)
// =========================================================================
function buildColumns(
  slug: string,
  data: ReturnType<typeof useClinic>,
  opts: {
    busyRowId: string | null;
    onOpenExam: (row: Row, download: boolean) => void;
  },
): DataColumn<Row>[] {
  switch (slug) {
    case "pacientes":
      return [
        {
          key: "full_name",
          label: "Paciente",
          render: (r) => <Person name={r["full_name"]} sub={r["email"]} />,
        },
        { key: "cpf", label: "CPF", render: (r) => maskCpfPreview(r["cpf"]) },
        { key: "phone", label: "WhatsApp", render: (r) => String(r["phone"] ?? "—") },
        { key: "birth_date", label: "Nascimento", render: (r) => formatDateBr(r["birth_date"]) },
      ];
    case "medicos":
      return [
        {
          key: "full_name",
          label: "Médico",
          render: (r) => <Person name={r["full_name"]} sub={r["email"]} />,
        },
        { key: "specialty", label: "Especialidade", render: (r) => String(r["specialty"] ?? "—") },
        {
          key: "active",
          label: "Status",
          render: (r) => <StatusBadge value={r["active"] ? "Ativo" : "Inativo"} />,
        },
      ];
    case "agenda":
      return [
        {
          key: "scheduled_date",
          label: "Data / Hora",
          render: (r) => (
            <div>
              <strong className={styles.cellStrong}>{formatDateBr(r["scheduled_date"])}</strong>
              <small className={styles.cellSub}>{String(r["scheduled_time"]).slice(0, 5)}</small>
            </div>
          ),
        },
        {
          key: "patient_name",
          label: "Paciente",
          render: (r) => <Person name={r["patient_name"]} />,
        },
        { key: "doctor_name", label: "Médico", render: (r) => String(r["doctor_name"] ?? "—") },
        {
          key: "exam_or_consult_type",
          label: "Atendimento",
          render: (r) => String(r["exam_or_consult_type"] ?? "—"),
        },
        { key: "status", label: "Status", render: (r) => <StatusBadge value={r["status"]} /> },
      ];
    case "resultados":
      return [
        {
          key: "patient_name",
          label: "Paciente",
          render: (r) => <Person name={r["patient_name"]} />,
        },
        {
          key: "title",
          label: "Exame",
          render: (r) => (
            <div className={styles.examCellWrap}>
              <strong className={styles.cellStrong}>{String(r["title"])}</strong>
              <small className={styles.cellSub}>{String(r["category"])}</small>
            </div>
          ),
        },
        { key: "exam_date", label: "Data", render: (r) => formatDateBr(r["exam_date"]) },
        {
          key: "status",
          label: "Status",
          render: (r) => {
            const status = String(r["status"] ?? "—");
            const downloadedAt = r["downloaded_at"];
            const viewedAt = r["viewed_at"];
            if (status === "Realizado") {
              return <span className={styles.performedLabel}>Realizado</span>;
            }
            const receiptLabel = downloadedAt ? "Baixado" : viewedAt ? "Visualizado" : null;
            const receiptTitle = downloadedAt
              ? `Baixado pelo paciente em ${formatDateTimeBr(downloadedAt)}`
              : viewedAt
                ? `Visualizado pelo paciente em ${formatDateTimeBr(viewedAt)}`
                : undefined;

            return (
              <div className={styles.statusCellStack}>
                <StatusBadge value={status} />
                {receiptLabel && (
                  <span className={styles.receiptHint} title={receiptTitle}>
                    <Eye className="h-3 w-3 shrink-0" />
                    {receiptLabel}
                  </span>
                )}
              </div>
            );
          },
        },
        {
          key: "document",
          label: "Documento",
          render: (r) => {
            const hasAttachedFile = Boolean(r["has_file"] || r["file_path"]);
            if (!hasAttachedFile) {
              return <span className={styles.docEmpty}>—</span>;
            }
            const isBusy = opts.busyRowId === r.id;
            return (
              <div className={styles.docActions}>
                <button
                  type="button"
                  className={styles.docIconBtn}
                  title="Visualizar laudo"
                  aria-label="Visualizar laudo"
                  data-tooltip="Visualizar laudo"
                  disabled={isBusy}
                  onClick={() => opts.onOpenExam(r, false)}
                >
                  {isBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Eye className="h-4 w-4" />
                  )}
                </button>
                <button
                  type="button"
                  className={styles.docIconBtn}
                  title="Baixar laudo"
                  aria-label="Baixar laudo"
                  data-tooltip="Baixar laudo"
                  disabled={isBusy}
                  onClick={() => opts.onOpenExam(r, true)}
                >
                  <Download className="h-4 w-4" />
                </button>
              </div>
            );
          },
        },
      ];
    case "procedimentos":
      return [
        { key: "name", label: "Procedimento", render: (r) => String(r["name"] ?? "—") },
        {
          key: "financial_category",
          label: "Categoria",
          render: (r) => String(r["financial_category"] ?? "—"),
        },
        {
          key: "price_cash",
          label: "Dinheiro ou PIX",
          align: "right",
          render: (r) =>
            r["price_cash_bundle"] !== null &&
            r["price_cash_bundle"] !== undefined &&
            Number(r["price_cash_bundle"]) !== Number(r["price_cash"])
              ? `${money(Math.min(Number(r["price_cash_bundle"]), Number(r["price_cash"])))} – ${money(Math.max(Number(r["price_cash_bundle"]), Number(r["price_cash"])))}`
              : money(r["price_cash"]),
        },
        {
          key: "price_card",
          label: "Cartão",
          align: "right",
          render: (r) =>
            r["price_card_bundle"] !== null &&
            r["price_card_bundle"] !== undefined &&
            Number(r["price_card_bundle"]) !== Number(r["price_card"])
              ? `${money(Math.min(Number(r["price_card_bundle"]), Number(r["price_card"])))} – ${money(Math.max(Number(r["price_card_bundle"]), Number(r["price_card"])))}`
              : money(r["price_card"]),
        },
        {
          key: "active",
          label: "Status",
          render: (r) => <StatusBadge value={r["active"] ? "Ativo" : "Inativo"} />,
        },
      ];
    case "financeiro":
      return [
        {
          key: "transaction_date",
          label: "Data",
          render: (r) => formatDateBr(r["transaction_date"]),
        },
        {
          key: "patient_name",
          label: "Paciente",
          render: (r) =>
            !r["patient_id"] ||
            !r["patient_name"] ||
            r["patient_name"] === "Não informado" ? (
              "Não informado"
            ) : (
              <Person name={r["patient_name"]} />
            ),
        },
        {
          key: "procedure_name",
          label: "Procedimento",
          render: (r) => (
            <div>
              <strong className={styles.cellStrong}>{String(r["procedure_name"] ?? "—")}</strong>
              <div className={styles.procedureSubRow}>
                {!r["medication_movement_id"] && (
                  <small className={styles.cellSub}>{String(r["financial_category"])}</small>
                )}
                {Boolean(r["exam_result_id"]) && (
                  <span className={styles.originBadge}>Exame</span>
                )}
                {Boolean(r["medication_movement_id"]) && (
                  <span className={cn(styles.originBadge, styles.originBadgeMed)}>Medicamento</span>
                )}
              </div>
            </div>
          ),
        },
        {
          key: "payment_method",
          label: "Pagamento",
          render: (r) =>
            r["payment_method"] === "Dinheiro"
              ? "Dinheiro ou PIX"
              : String(r["payment_method"] ?? "—"),
        },
        {
          key: "amount",
          label: "Valor",
          align: "right",
          render: (r) => <strong className={styles.cellAmount}>{money(r["amount"])}</strong>,
        },
      ];
    case "caixa":
      return [
        { key: "closing_date", label: "Data", render: (r) => formatDateBr(r["closing_date"]) },
        {
          key: "closed_by_name",
          label: "Responsável",
          render: (r) => String(r["closed_by_name"] ?? "—"),
        },
        {
          key: "system_total",
          label: "Total sistema",
          align: "right",
          render: (r) =>
            money(Number(r["system_total_cash"] ?? 0) + Number(r["system_total_card"] ?? 0)),
        },
        {
          key: "declared_total",
          label: "Total conferido",
          align: "right",
          render: (r) => money(Number(r["declared_cash"] ?? 0) + Number(r["declared_card"] ?? 0)),
        },
        {
          key: "diff",
          label: "Conferência",
          render: (r) => {
            const diff =
              Number(r["declared_cash"] ?? 0) +
              Number(r["declared_card"] ?? 0) -
              (Number(r["system_total_cash"] ?? 0) + Number(r["system_total_card"] ?? 0));
            return Math.abs(diff) < 0.01 ? (
              <StatusBadge value="Conferido" tone="success" />
            ) : (
              <StatusBadge value={`Divergência ${money(diff)}`} tone="danger" />
            );
          },
        },
      ];
    case "funcionarios":
      return [
        {
          key: "full_name",
          label: "Técnico de Enfermagem",
          render: (r) => <Person name={r["full_name"]} sub={r["job_title"]} />,
        },
        {
          key: "base_salary",
          label: "Salário base",
          align: "right",
          render: (r) => money(r["base_salary"]),
        },
        {
          key: "shift",
          label: "Jornada padrão",
          render: (r) =>
            `Almoço ${String(r["expected_lunch_out"] ?? "12:00").slice(0, 5)} · Saída ${String(r["expected_clock_out"] ?? "18:00").slice(0, 5)}`,
        },
        {
          key: "active",
          label: "Status",
          render: (r) => <StatusBadge value={r["active"] ? "Ativo" : "Inativo"} />,
        },
      ];
    case "ponto":
    case "horas":
      return [
        {
          key: "employee_name",
          label: "Funcionário",
          render: (r) => <Person name={r["employee_name"]} />,
        },
        { key: "entry_date", label: "Data", render: (r) => formatDateBr(r["entry_date"]) },
        {
          key: "clock_in",
          label: "Entrada / Almoço",
          render: (r) =>
            `${String(r["clock_in"] ?? "—").slice(0, 5)} · ${String(r["lunch_out"] ?? "—").slice(0, 5)}`,
        },
        {
          key: "clock_out",
          label: "Retorno / Saída",
          render: (r) =>
            `${String(r["lunch_in"] ?? "—").slice(0, 5)} · ${String(r["clock_out"] ?? "—").slice(0, 5)}`,
        },
        {
          key: "overtime_minutes",
          label: "Horas extras",
          align: "right",
          render: (r) => (
            <strong className={styles.cellPrimary}>
              {hours(Number(r["overtime_minutes"] ?? 0))}
            </strong>
          ),
        },
      ];
    case "folgas":
      return [
        {
          key: "employee_name",
          label: "Funcionário",
          render: (r) => <Person name={r["employee_name"]} />,
        },
        { key: "off_date", label: "Data", render: (r) => formatDateBr(r["off_date"]) },
        {
          key: "hours_deducted",
          label: "Banco de horas",
          render: (r) =>
            Number(r["hours_deducted"] ?? 0) > 0
              ? `-${String(r["hours_deducted"])}h abatidas`
              : r["deduct_from_overtime"]
                ? "Abater 8h"
                : "Sem abatimento",
        },
        { key: "status", label: "Status", render: (r) => <StatusBadge value={r["status"]} /> },
      ];
    case "vales":
      return [
        {
          key: "employee_name",
          label: "Funcionário",
          render: (r) => <Person name={r["employee_name"]} />,
        },
        { key: "request_date", label: "Data", render: (r) => formatDateBr(r["request_date"]) },
        {
          key: "amount",
          label: "Valor",
          align: "right",
          render: (r) => <strong className={styles.cellAmount}>{money(r["amount"])}</strong>,
        },
        { key: "status", label: "Status", render: (r) => <StatusBadge value={r["status"]} /> },
      ];
    case "horarios":
      return [
        { key: "doctor_name", label: "Médico", render: (r) => <Person name={r["doctor_name"]} /> },
        {
          key: "when",
          label: "Dia / Data",
          render: (r) =>
            r["specific_date"]
              ? formatDateBr(r["specific_date"])
              : r["day_of_week"] !== null && r["day_of_week"] !== undefined
                ? (WEEKDAYS[Number(r["day_of_week"])] ?? "—")
                : "—",
        },
        {
          key: "window",
          label: "Horário",
          render: (r) =>
            `${String(r["start_time"]).slice(0, 5)} – ${String(r["end_time"]).slice(0, 5)}`,
        },
        {
          key: "service_type",
          label: "Atendimento",
          render: (r) => (
            <div className={styles.inlineBadgeRow}>
              <span>{String(r["service_type"])}</span>
              {Boolean(r["has_ultrasound"]) && <StatusBadge value="Ultrassom" tone="info" />}
            </div>
          ),
        },
        {
          key: "active",
          label: "Status",
          render: (r) => <StatusBadge value={r["active"] ? "Ativo" : "Inativo"} />,
        },
      ];
    case "usuarios":
    default:
      return [
        {
          key: "user_id",
          label: "Usuário",
          render: (r) => (
            <Person
              name={String(
                r["full_name"] ??
                  r["name"] ??
                  data.rows.profiles.find((p) => p.id === r["user_id"])?.["full_name"] ??
                  r["user_id"],
              )}
              sub={r["email"] ? String(r["email"]) : undefined}
            />
          ),
        },
        {
          key: "role",
          label: "Perfil",
          render: (r) => <StatusBadge value={getRoleLabel(String(r["role"] ?? ""))} tone="info" />,
        },
        {
          key: "status",
          label: "Status",
          render: (r) => (
            <StatusBadge value={r["active"] === false ? "Desativado" : "Ativo"} />
          ),
        },
      ];
  }
}

function buildDetailItems(
  slug: string,
  row: Row,
  data: ReturnType<typeof useClinic>,
): Array<{ label: string; value: ReactNode }> {
  const formatDateTime = (v: unknown) => formatDateTimeBr(v);
  const formatDate = (v: unknown) => formatDateBr(v);

  switch (slug) {
    case "financeiro":
      return [
        {
          label: "Paciente",
          value:
            !row["patient_id"] || !row["patient_name"]
              ? "Não informado"
              : String(row["patient_name"]),
        },
        { label: "Item", value: String(row["procedure_name"] ?? "—") },
        {
          label: "Forma de pagamento",
          value:
            row["payment_method"] === "Dinheiro"
              ? "Dinheiro ou PIX"
              : String(row["payment_method"] ?? "—"),
        },
        { label: "Valor", value: money(row["amount"]) },
        { label: "Data do lançamento", value: formatDate(row["transaction_date"]) },
        {
          label: "Registrado por",
          value: String(
            row["recorded_by_name"] ??
              data.rows.profiles.find((p) => String(p.id) === String(row["recorded_by"] ?? ""))?.[
                "full_name"
              ] ??
              (row["recorded_by"] !== null &&
              row["recorded_by"] !== undefined &&
              String(row["recorded_by"]) === data.userId
                ? data.name
                : "—"),
          ),
        },
        {
          label: "Observações",
          value: row["notes"] ? String(row["notes"]) : "Sem observações",
        },
        { label: "Criado em", value: formatDateTime(row["created_at"]) },
      ];
    case "pacientes":
      return [
        { label: "Nome completo", value: String(row["full_name"] ?? "—") },
        {
          label: "Usuário do portal",
          value: row["username"] ? String(row["username"]) : "Não gerado",
        },
        { label: "CPF completo", value: String(row["cpf"] ?? "—") },
        { label: "Data de nascimento", value: formatDate(row["birth_date"]) },
        { label: "Telefone / WhatsApp", value: String(row["phone"] ?? "—") },
        { label: "E-mail", value: String(row["email"] ?? "—") },
      ];
    case "resultados": {
      const canSeeFinance = data.role === "admin" || data.role === "recepcao";
      const hasCashEntry = Boolean(row["registered_in_cash"]);
      const paymentLabel =
        row["payment_method"] === "Dinheiro"
          ? "Dinheiro ou PIX"
          : row["payment_method"]
            ? String(row["payment_method"])
            : "—";

      return [
        { label: "Paciente", value: String(row["patient_name"] ?? "—") },
        { label: "Médico", value: String(row["doctor_name"] ?? "—") },
        { label: "Exame", value: `${String(row["title"])} (${String(row["category"])})` },
        { label: "Data do exame", value: formatDate(row["exam_date"]) },
        { label: "Status", value: <StatusBadge value={row["status"]} /> },
        ...(canSeeFinance
          ? [
              {
                label: "Caixa do dia",
                value: hasCashEntry
                  ? `Lançado (${paymentLabel} · ${money(row["financial_total"])})`
                  : "Sem lançamento no caixa",
              },
            ]
          : []),
        { label: "Liberado em", value: formatDateTime(row["released_at"]) },
        { label: "Visualizado pelo paciente", value: formatDateTime(row["viewed_at"]) },
        { label: "Baixado pelo paciente", value: formatDateTime(row["downloaded_at"]) },
        { label: "Observações", value: String(row["notes"] ?? "Sem observações") },
      ];
    }
    case "caixa":
      return [
        { label: "Data do fechamento", value: formatDate(row["closing_date"]) },
        { label: "Responsável", value: String(row["closed_by_name"] ?? "—") },
        { label: "Dinheiro ou PIX (Sistema)", value: money(row["system_total_cash"]) },
        { label: "Dinheiro ou PIX (Conferido)", value: money(row["declared_cash"]) },
        { label: "Cartão (Sistema)", value: money(row["system_total_card"]) },
        { label: "Cartão (Conferido)", value: money(row["declared_card"]) },
        { label: "Registrado em", value: formatDateTime(row["created_at"]) },
        { label: "Observações", value: String(row["notes"] ?? "Sem observações") },
      ];
    case "medicos":
      return [
        { label: "Nome completo", value: String(row["full_name"] ?? "—") },
        { label: "CRM", value: String(row["crm"] ?? "—") },
        { label: "Especialidade", value: String(row["specialty"] ?? "—") },
        { label: "E-mail", value: String(row["email"] ?? "—") },
        { label: "CPF", value: String(row["cpf"] ?? "—") },
        { label: "Telefone / WhatsApp", value: String(row["phone"] ?? "—") },
        { label: "Status", value: <StatusBadge value={row["active"] ? "Ativo" : "Inativo"} /> },
      ];
    case "funcionarios":
      return [
        { label: "Nome completo", value: String(row["full_name"] ?? "—") },
        { label: "CPF", value: String(row["cpf"] ?? "—") },
        { label: "E-mail", value: String(row["email"] ?? "—") },
        { label: "Cargo / Departamento", value: `${String(row["job_title"] ?? "—")} · ${String(row["department"] ?? "Recepção")}` },
        { label: "Salário base", value: money(row["base_salary"]) },
        { label: "Admissão", value: formatDate(row["hire_date"]) },
        {
          label: "Jornada padrão",
          value: `8h · Almoço ${String(row["expected_lunch_out"] ?? "12:00")} · Saída ${String(row["expected_clock_out"] ?? "18:00")}`,
        },
      ];
    default:
      return Object.entries(row)
        .filter(([k]) => !["id", "patient_id", "doctor_id", "employee_id", "exam_catalog_id"].includes(k))
        .map(([k, v]) => ({
          label: k.replace(/_/g, " "),
          value:
            k === "status" ? (
              <StatusBadge value={v} />
            ) : k === "user_id" ? (
              String(data.rows.profiles.find((p) => p.id === v)?.["full_name"] ?? v)
            ) : v === null || v === "" ? (
              "—"
            ) : typeof v === "boolean" ? (
              v ? "Sim" : "Não"
            ) : k.endsWith("_date") ? (
              formatDate(v)
            ) : k.endsWith("_at") ? (
              formatDateTime(v)
            ) : (
              String(v)
            ),
        }));
  }
}

// =========================================================================
// QUICK PUNCH CARD (Centered clock + next step highlighted as primary CTA)
// =========================================================================
function QuickPunchCard({
  isPending,
  onPunch,
}: {
  isPending: boolean;
  onPunch: (kind: "clock_in" | "lunch_out" | "lunch_in" | "clock_out") => void;
}) {
  const data = useClinic();
  const canManageEmployees = hasCapability(data.role, "canManageEmployees");
  const employees = useLookupTable("employees", canManageEmployees);
  const timeEntries = useLookupTable("time_entries", true);
  const me = canManageEmployees
    ? employees.find((e) => String(e["user_id"] ?? e["profile_id"] ?? "") === data.userId)
    : undefined;
  const todayEntry = timeEntries.find((r) =>
    me ? r["employee_id"] === me.id && r["entry_date"] === today() : r["entry_date"] === today(),
  );

  const steps: ReadonlyArray<
    readonly ["clock_in" | "lunch_out" | "lunch_in" | "clock_out", string]
  > = [
    ["clock_in", "Entrada"],
    ["lunch_out", "Saída Almoço"],
    ["lunch_in", "Retorno Almoço"],
    ["clock_out", "Saída Final"],
  ];

  const nextStep = steps.find(([k]) => !todayEntry?.[k]);

  return (
    <section className={styles.punchPanel}>
      <div className={styles.punchInner}>
        <ClockDisplay centered />

        {nextStep ? (
          <Button
            size="lg"
            disabled={isPending}
            className={styles.punchMainBtn}
            onClick={() => onPunch(nextStep[0])}
          >
            {isPending ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Clock3 className="h-4 w-4" />
            )}
            Registrar {nextStep[1]}
          </Button>
        ) : (
          <StatusBadge value="Jornada de hoje concluída" tone="success" />
        )}

        <div className={styles.punchSteps}>
          {steps.map(([kind, label]) => {
            const stamped = todayEntry?.[kind];
            const isNext = nextStep?.[0] === kind;
            return (
              <button
                key={kind}
                type="button"
                disabled={isPending || Boolean(stamped) || !isNext}
                onClick={() => onPunch(kind)}
                className={cn(
                  styles.punchTile,
                  Boolean(stamped) && styles.punchTileDone,
                  !stamped && isNext && styles.punchTileNext,
                )}
              >
                <span className={styles.punchTileLabel}>{label}</span>
                <strong className={styles.punchTileTime}>
                  {stamped ? String(stamped).slice(0, 5) : "—"}
                </strong>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

// =========================================================================
// COVERAGE CALENDAR WITH PROACTIVE ULTRASOUND WARNING BEFORE CLICKING
// =========================================================================
function CoverageCalendar({
  month,
  onDate,
  onRequestForDate,
}: {
  month: string;
  onDate: (d: string) => void;
  onRequestForDate: (d: string) => void;
}) {
  const data = useClinic();
  const selected = month || today().slice(0, 7);
  const start = new Date(selected + "-01T12:00:00");
  const days = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
  const [selectedBlockedDay, setSelectedBlockedDay] = useState<string | null>(null);

  const live = useQuery({
    queryKey: ["coverage", selected],
    enabled: !data.demo,
    queryFn: () => getLeaveCalendar(selected + "-01"),
  });

  const dayList = Array.from({ length: days }, (_, i) => {
    const day = `${selected}-${String(i + 1).padStart(2, "0")}`;
    const cov = data.demo
      ? leaveCoverage(data.rows, day)
      : live.data?.find((r) => r.day === day);
    return { num: i + 1, day, cov };
  });

  const blockedUltrasoundDays = dayList.filter((d) => d.cov?.ultrasound && !d.cov.available);

  return (
    <section className={styles.calendarCard}>
      <div className={styles.sectionHeader}>
        <div>
          <h2 className={styles.calendarTitle}>
            Calendário de cobertura · {formatMonthBr(selected)}
          </h2>
          <p className={styles.calendarSub}>
            Clique em um dia disponível para solicitar folga ou filtrar registros.
          </p>
        </div>
        <div className={styles.calendarLegend}>
          <span className={styles.legendDotRow}>
            <i className={styles.dotOk} />
            Disponível
          </span>
          <span className={styles.legendDotRow}>
            <i className={styles.dotBlocked} />
            Ultrassom bloqueado
          </span>
        </div>
      </div>

      {/* Proactive Warning Banner BEFORE clicking */}
      {(selectedBlockedDay || blockedUltrasoundDays.length > 0) && (
        <div role="alert" className={styles.calendarWarning}>
          <AlertTriangle className={styles.warningIcon} />
          <div>
            <strong className={styles.warningStrong}>
              {selectedBlockedDay
                ? `Folga bloqueada em ${formatDateBr(selectedBlockedDay)}: `
                : `${blockedUltrasoundDays.length} dia(s) com bloqueio de Ultrassom neste mês: `}
            </strong>
            Não é possível liberar folga nos dias destacados em vermelho pois há Ultrassom agendado
            e apenas 1 funcionária escalada na recepção.
          </div>
        </div>
      )}

      {live.isError ? (
        <p role="alert" className={styles.slotsError}>
          Não foi possível carregar o calendário de cobertura.
        </p>
      ) : (
        <div className={styles.calendarGrid}>
          {dayList.map(({ num, day, cov }) => {
            const blocked = Boolean(cov?.ultrasound && !cov.available);
            const ultrasoundOk = Boolean(cov?.ultrasound && cov.available);
            return (
              <button
                key={day}
                type="button"
                title={
                  blocked
                    ? "Não é possível liberar folga neste dia pois há Ultrassom agendado e apenas 1 funcionária escalada."
                    : "Clique para filtrar ou solicitar folga"
                }
                onClick={() => {
                  onDate(day);
                  if (blocked) {
                    setSelectedBlockedDay(day);
                    toast.warning(
                      "Não é possível liberar folga neste dia pois há Ultrassom agendado e apenas 1 funcionária escalada.",
                    );
                  } else {
                    setSelectedBlockedDay(null);
                    onRequestForDate(day);
                  }
                }}
                className={cn(
                  styles.dayBtn,
                  blocked && styles.dayBlocked,
                  ultrasoundOk && styles.dayUltrasound,
                )}
              >
                <div className={styles.dayTop}>
                  <strong className={styles.dayNum}>{num}</strong>
                  {blocked && <AlertTriangle className={styles.dayWarnIcon} />}
                </div>
                <span className={styles.dayKind}>
                  {cov?.ultrasound ? "Ultrassom" : "Regular"}
                </span>
                <small className={styles.dayCount}>
                  {cov ? `${cov.remaining} na recepção` : "…"}
                </small>
                <span className={blocked ? styles.dayStatusBlocked : styles.dayStatusOk}>
                  {blocked ? "Bloqueado" : "Disponível"}
                </span>
              </button>
            );
          })}
        </div>
      )}
    </section>
  );
}

// =========================================================================
// AVAILABLE AGENDA SLOTS (Patient Portal & Reception Agenda)
// =========================================================================
function AvailableAgenda({
  onSelectSlot,
  onRequest,
}: {
  onSelectSlot: (prefill: Record<string, string>) => void;
  onRequest: () => void;
}) {
  const data = useClinic();
  const doctors = useLookupTable("doctors", true);
  const [doctor, setDoctor] = useState("");
  const [day, setDay] = useState(today());

  const slots = useQuery({
    queryKey: ["slots", doctor, day],
    enabled: !data.demo && Boolean(doctor),
    queryFn: () => getAvailableSlots(doctor, day),
  });

  const demoSlots = data.rows.doctor_schedules
    .filter((r) => r["doctor_id"] === doctor && scheduleMatches(r, day))
    .flatMap((s) => {
      const start = String(s["start_time"]).split(":").map(Number);
      const end = String(s["end_time"]).split(":").map(Number);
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
        ) {
          result.push({ slot: time, service: String(s["service_type"]) });
        }
      }
      return result;
    });

  const availableList = data.demo ? demoSlots : (slots.data ?? []);

  return (
    <section className={styles.agendaCard}>
      <div className={styles.agendaFilters}>
        <div className={styles.agendaDoctorSelect}>
          <Select value={doctor} onValueChange={setDoctor}>
            <SelectTrigger aria-label="Consultar médico" className={styles.choiceTrigger}>
              <SelectValue placeholder="Selecione o médico ou especialidade" />
            </SelectTrigger>
            <SelectContent>
              {doctors
                .filter((d) => d["active"])
                .map((d) => (
                  <SelectItem key={d.id} value={d.id}>
                    {String(d["full_name"])} · {String(d["specialty"])}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </div>

        <DateInput
          aria-label="Dia dos horários livres"
          className={styles.dateInput}
          value={day}
          onChange={setDay}
        />

        {canWrite("agenda", data.role) && (
          <Button size="sm" onClick={onRequest}>
            <Plus className="h-4 w-4" />
            Solicitar agendamento
          </Button>
        )}
      </div>

      {doctor && (
        <div className={styles.slotsSection}>
          {!data.demo && slots.isPending ? (
            <div className={styles.slotsLoading}>
              <Loader2 className="h-4 w-4 animate-spin" />
              Consultando horários livres…
            </div>
          ) : slots.isError ? (
            <p role="alert" className={styles.slotsError}>
              Não foi possível consultar os horários disponíveis.
            </p>
          ) : availableList.length === 0 ? (
            <p className={styles.slotsEmpty}>
              Não há horários livres para este médico na data selecionada.
            </p>
          ) : (
            <div className={styles.slotList}>
              {availableList.map((s) => (
                <button
                  key={s.slot + s.service}
                  type="button"
                  onClick={() =>
                    canWrite("agenda", data.role) &&
                    onSelectSlot({
                      doctor_id: doctor,
                      scheduled_date: day,
                      scheduled_time: s.slot.slice(0, 5),
                      exam_or_consult_type: s.service,
                    })
                  }
                  className={styles.slotChip}
                >
                  <Clock3 className="h-3.5 w-3.5" />
                  {s.slot.slice(0, 5)} · {s.service}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
