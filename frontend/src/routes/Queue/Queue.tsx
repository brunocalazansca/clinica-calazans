import { useMemo, useRef, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  ClipboardPlus,
  Clock3,
  FileCheck2,
  FilePenLine,
  FileText,
  FileUp,
  Info,
  ListOrdered,
  Loader2,
  Megaphone,
  Search,
  ShieldAlert,
  Trash2,
  Upload,
  UserCheck,
  UserX,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ClinicLayout } from "@/components/ClinicLayout/ClinicLayout";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { DataTable, type DataColumn, type RowMenuAction } from "@/components/DataTable/DataTable";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton/LoadingSkeleton";
import { Person } from "@/components/Person/Person";
import { StatusBadge } from "@/components/StatusBadge/StatusBadge";
import { Button } from "@/components/Button/Button";
import { Input } from "@/components/Input/Input";
import { Label } from "@/components/Label/Label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/Dialog/Dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/Popover/Popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/Select/Select";
import { Tabs, TabsList, TabsTrigger } from "@/components/Tabs/Tabs";
import { InfoTooltip, TooltipProvider } from "@/components/Tooltip/Tooltip";
import { ConfirmDialog } from "@/components/ConfirmDialog/ConfirmDialog";
import { PinConfirmDialog } from "@/components/PinConfirmDialog/PinConfirmDialog";
import { uploadExamResultFile } from "@/lib/api";
import { money, type ClinicData } from "@/lib/clinic";
import { clinicHead } from "@/lib/clinic-head";
import {
  abbreviateUltrassonografia,
  formatDoctorShortName,
  formatDoctorTooltip,
  formatPatientShortName,
} from "@/lib/format-name";
import {
  enforceModuleAccess,
  invalidateClinicTable,
  requireAuth,
  useClinic,
  useLookupTable,
} from "@/lib/clinic-query";
import { useDebounce } from "@/hooks/useDebounce";
import { hasCapability } from "@/lib/permissions";
import { clinicalDemoStore } from "@/services/clinicalDemoStore";
import {
  queueService,
  type QueueEntryItem,
  type QueuePriority,
  type QueueServiceType,
  type QueueStatus,
} from "@/services/queueService";
import { cn } from "@/lib/utils";
import styles from "./Queue.module.scss";

export const Route = createFileRoute("/atendimento")({
  beforeLoad: requireAuth,
  loader: ({ context }) => enforceModuleAccess(context.queryClient, "queue"),
  head: () =>
    clinicHead("Fila de Atendimento", "Gerencie a ordem de chamada e inicie atendimentos."),
  pendingComponent: () => <LoadingSkeleton variant="page" />,
  component: QueuePage,
});

const SERVICE_LABELS: Record<QueueServiceType, string> = {
  consulta: "Consulta",
  clinico: "Clínico",
  ultrassom: "Ultrassom",
  endoscopia: "Endoscopia",
  colonoscopia: "Colonoscopia",
  laboratorial: "Laboratorial",
};

const IMAGE_SERVICE_TYPES: ReadonlySet<QueueServiceType> = new Set([
  "ultrassom",
]);

const ALLOWED_REPORT_TYPES = ["application/pdf", "image/jpeg", "image/png"];
const MAX_REPORT_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

const PRIORITY_LABELS: Record<QueuePriority, string> = {
  normal: "Normal",
  prioritario: "Prioritário",
  urgente: "Urgente",
};

const STATUS_LABELS: Record<QueueStatus, string> = {
  aguardando: "Aguardando",
  chamado: "Chamado",
  em_atendimento: "Em atendimento",
  finalizado: "Finalizado",
  ausente: "Ausente",
};

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function isUltrasoundEntry(entry: QueueEntryItem): boolean {
  return entry.service_type === "ultrassom";
}

function isLaboratorialEntry(entry: QueueEntryItem): boolean {
  return entry.service_type === "laboratorial";
}

function isClinicalExamEntry(entry: QueueEntryItem): boolean {
  return entry.service_type === "clinico";
}

function isPendingImageExam(entry: QueueEntryItem): boolean {
  return Boolean(
    entry.exam_result_id &&
      IMAGE_SERVICE_TYPES.has(entry.service_type) &&
      !entry.exam_result?.has_file,
  );
}

function parseExamTitles(title: string | null | undefined): string[] {
  const items = String(title ?? "")
    .split(/\s*·\s*/)
    .map((part) => part.trim())
    .filter(Boolean);
  return items.length > 0 ? items : ["Exame vinculado"];
}

export function QueuePage() {
  const clinic = useClinic();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<"aguardando" | "em_atendimento" | "finalizados">("aguardando");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const [doctorFilter, setDoctorFilter] = useState("all");

  const [pinAction, setPinAction] = useState<{ label: string; run: () => void } | null>(null);
  const [entryToRemove, setEntryToRemove] = useState<QueueEntryItem | null>(null);
  const [confirmUltrasoundEntry, setConfirmUltrasoundEntry] = useState<QueueEntryItem | null>(null);
  const [finalizeExamEntry, setFinalizeExamEntry] = useState<QueueEntryItem | null>(null);
  const [reportFile, setReportFile] = useState<File | null>(null);
  const [draggingReport, setDraggingReport] = useState(false);
  const reportInputRef = useRef<HTMLInputElement | null>(null);

  const canOpenVisit = hasCapability(clinic.role, "canOpenVisitFromQueue");
  const canCallLaboratorial = hasCapability(clinic.role, "canCallLaboratorialFromQueue");
  const canRemoveFromQueue = hasCapability(clinic.role, "canRemoveFromQueue");
  const canViewClinicalDocuments = hasCapability(clinic.role, "canViewClinicalDocuments");

  function canCallEntry(entry: QueueEntryItem): boolean {
    if (isLaboratorialEntry(entry)) return canCallLaboratorial;
    if (isUltrasoundEntry(entry)) return clinic.role === "medico";
    return true;
  }

  const doctors = useLookupTable("doctors", clinic.role !== "paciente" && clinic.role !== "medico");

  const queueQuery = useQuery({
    queryKey: ["clinical-queue", clinic.role, clinic.userId],
    queryFn: () => queueService.list(),
    staleTime: 20_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  function invalidateQueueAndExams() {
    void queryClient.invalidateQueries({ queryKey: ["clinical-queue"] });
    void queryClient.invalidateQueries({ queryKey: ["queue"] });
    invalidateClinicTable(queryClient, "exam_results");
  }

  function closeFinalizeDialog() {
    setFinalizeExamEntry(null);
    setReportFile(null);
    setDraggingReport(false);
    if (reportInputRef.current) {
      reportInputRef.current.value = "";
    }
  }

  function pickReportFile(file: File | null) {
    if (!file) return;
    if (!ALLOWED_REPORT_TYPES.includes(file.type)) {
      toast.error("Formato inválido. Selecione um arquivo PDF, JPG ou PNG.");
      return;
    }
    if (file.size > MAX_REPORT_SIZE_BYTES) {
      toast.error("O arquivo excede o limite de 10 MB.");
      return;
    }
    setReportFile(file);
  }

  const statusMutation = useMutation({
    mutationFn: async ({
      id,
      status,
    }: {
      id: string;
      status: QueueStatus;
      successMessage?: string;
      openChartFor?: QueueEntryItem;
    }) => {
      const updated = await queueService.updateStatus(id, { status });
      if (clinic.demo && status === "finalizado" && updated.exam_result_id) {
        const isLab = updated.service_type === "laboratorial";
        if (!isLab) {
          queryClient.setQueryData<ClinicData>(["clinic"], (old) =>
            old
              ? {
                  ...old,
                  rows: {
                    ...old.rows,
                    exam_results: old.rows.exam_results.map((r) =>
                      r.id === updated.exam_result_id
                        ? {
                            ...r,
                            status: r["has_file"] || r["file_path"] ? "Disponível" : "Realizado",
                          }
                        : r,
                    ),
                  },
                }
              : old,
          );
          const demoEntry = clinicalDemoStore.queue.find((q) => q.id === id);
          if (demoEntry?.exam_result) {
            demoEntry.exam_result = {
              ...demoEntry.exam_result,
              status: demoEntry.exam_result.has_file ? "Disponível" : "Realizado",
            };
          }
        }
      }
      return updated;
    },
    onSuccess: (updated, vars) => {
      invalidateQueueAndExams();
      toast.success(vars.successMessage ?? `Status atualizado para "${STATUS_LABELS[updated.status]}".`);
      if (vars.openChartFor) {
        openPatientChart(vars.openChartFor);
      }
    },
    onError: (err) => toast.error(err.message),
  });

  const finalizeWithReportMutation = useMutation({
    mutationFn: async ({
      entry,
      file,
    }: {
      entry: QueueEntryItem;
      file: File | null;
    }) => {
      if (entry.exam_result_id) {
        if (clinic.demo) {
          const nowIso = new Date().toISOString();
          const nextStatus = file ? "Disponível" : "Realizado";
          queryClient.setQueryData<ClinicData>(["clinic"], (old) =>
            old
              ? {
                  ...old,
                  rows: {
                    ...old.rows,
                    exam_results: old.rows.exam_results.map((r) =>
                      r.id === entry.exam_result_id
                        ? {
                            ...r,
                            status: nextStatus,
                            ...(file
                              ? {
                                  has_file: true,
                                  file_name: file.name,
                                  file_path: `demo/${file.name}`,
                                  released_at: r["released_at"] ?? nowIso,
                                }
                              : {
                                  released_at: null,
                                }),
                          }
                        : r,
                    ),
                  },
                }
              : old,
          );
          const demoEntry = clinicalDemoStore.queue.find((q) => q.id === entry.id);
          if (demoEntry?.exam_result) {
            demoEntry.exam_result = {
              ...demoEntry.exam_result,
              status: nextStatus,
              has_file: Boolean(file || demoEntry.exam_result.has_file),
            };
          }
        } else if (file) {
          // Upload report via existing POST /api/exams/{exam}/result (S3 private + Disponível)
          await uploadExamResultFile(entry.exam_result_id, file);
        }
      }

      return queueService.updateStatus(entry.id, { status: "finalizado" });
    },
    onSuccess: (_updated, vars) => {
      invalidateQueueAndExams();
      if (vars.file) {
        toast.success(
          `Atendimento finalizado e laudo de "${vars.entry.exam_result?.title ?? "exame"}" marcado como "Disponível" no Portal do Paciente!`,
        );
      } else {
        toast.success(
          'Atendimento finalizado como "Realizado". O exame foi movido para a aba Anexar Resultados caso precise enviar o arquivo depois.',
        );
      }
      closeFinalizeDialog();
    },
    onError: (err) => toast.error(err.message),
  });

  const callNextMutation = useMutation({
    mutationFn: () =>
      queueService.callNext(
        doctorFilter !== "all" ? doctorFilter : undefined,
        !canCallLaboratorial,
      ),
    onSuccess: (called) => {
      void queryClient.invalidateQueries({ queryKey: ["clinical-queue"] });
      void queryClient.invalidateQueries({ queryKey: ["queue"] });
      toast.success(`Paciente chamado: ${called.patient_name ?? "Paciente"}.`);
      if (isClinicalExamEntry(called)) {
        openPatientChart(called);
      }
    },
    onError: (err) => toast.error(err.message),
  });

  const removeMutation = useMutation({
    mutationFn: async (entry: QueueEntryItem) => {
      const result = await queueService.remove(entry.id);
      if (clinic.demo && entry.exam_result_id) {
        let removedCount = 0;
        let removedTotal = 0;
        queryClient.setQueryData<ClinicData>(["clinic"], (old) => {
          if (!old) return old;
          const kept = old.rows.financial_transactions.filter((tx) => {
            if (tx["exam_result_id"] === entry.exam_result_id) {
              removedCount += 1;
              removedTotal += Number(tx["amount"] ?? 0);
              return false;
            }
            return true;
          });
          return {
            ...old,
            rows: {
              ...old.rows,
              financial_transactions: kept,
            },
          };
        });
        return {
          ...result,
          removed_financial_count: removedCount,
          removed_financial_total: Math.round(removedTotal * 100) / 100,
        };
      }
      return result;
    },
    onSuccess: (result) => {
      invalidateQueueAndExams();
      invalidateClinicTable(queryClient, "financial_transactions");
      if (result.removed_financial_count > 0) {
        toast.success(
          `Paciente removido da fila e ${money(result.removed_financial_total)} removido do financeiro.`,
        );
      } else {
        toast.success("Paciente removido da fila de atendimento.");
      }
      setEntryToRemove(null);
    },
    onError: (err) => toast.error(err.message),
  });

  const allEntries = queueQuery.data ?? [];
  const { waitingCount, activeCount, doneCount } = useMemo(() => {
    let waiting = 0;
    let active = 0;
    let done = 0;
    for (const e of allEntries) {
      if (e.status === "aguardando") waiting += 1;
      else if (e.status === "chamado" || e.status === "em_atendimento") active += 1;
      else if (e.status === "finalizado" || e.status === "ausente") done += 1;
    }
    return { waitingCount: waiting, activeCount: active, doneCount: done };
  }, [allEntries]);

  const nextCallableWaiting = useMemo(
    () =>
      allEntries.find(
        (entry) =>
          entry.status === "aguardando" &&
          (doctorFilter === "all" || entry.doctor_id === doctorFilter) &&
          (!isLaboratorialEntry(entry) || canCallLaboratorial) &&
          (!isUltrasoundEntry(entry) || clinic.role === "medico"),
      ) ?? null,
    [allEntries, doctorFilter, canCallLaboratorial, clinic.role],
  );

  const filtered = useMemo(
    () =>
      allEntries.filter((entry) => {
        const matchesTab =
          tab === "aguardando"
            ? entry.status === "aguardando"
            : tab === "em_atendimento"
              ? entry.status === "chamado" || entry.status === "em_atendimento"
              : entry.status === "finalizado" || entry.status === "ausente";

        if (!matchesTab) return false;
        if (doctorFilter !== "all" && entry.doctor_id !== doctorFilter) return false;
        if (debouncedSearch) {
          const term = debouncedSearch.toLowerCase();
          const patientMatch = String(entry.patient_name ?? "").toLowerCase().includes(term);
          const examTitle = String(entry.exam_result?.title ?? "");
          const examMatch =
            examTitle.toLowerCase().includes(term) ||
            abbreviateUltrassonografia(examTitle).toLowerCase().includes(term);
          if (!patientMatch && !examMatch) return false;
        }
        return true;
      }),
    [allEntries, tab, doctorFilter, debouncedSearch],
  );

  if (clinic.role === "paciente") {
    return (
      <ClinicLayout active="queue" title="Fila de Atendimento">
        <section className={styles.restrictedCard}>
          <EmptyState
            icon={ShieldAlert}
            title="Acesso restrito"
            description="A fila de atendimento está disponível apenas para equipe clínica e recepção."
            action={
              <Button asChild>
                <Link to="/">Voltar à minha área</Link>
              </Button>
            }
          />
        </section>
      </ClinicLayout>
    );
  }

  function openPatientChart(entry: QueueEntryItem) {
    void navigate({
      to: "/prontuarios",
      search: {
        queueEntryId: entry.id,
        patientId: entry.patient_id,
        ...(entry.doctor_id ? { doctorId: entry.doctor_id } : {}),
      },
    });
  }

  function openClinicalDocuments(entry: QueueEntryItem) {
    void navigate({
      to: "/documentos-clinicos",
      search: {
        patientId: entry.patient_id,
        ...(entry.patient_name ? { patientName: entry.patient_name } : {}),
        ...(entry.doctor_id ? { doctorId: entry.doctor_id } : {}),
        ...(entry.visit_id ? { visitId: entry.visit_id } : {}),
      },
    });
  }

  function handleCallEntry(entry: QueueEntryItem) {
    if (isUltrasoundEntry(entry)) {
      setConfirmUltrasoundEntry(entry);
      return;
    }

    if (isLaboratorialEntry(entry)) {
      if (!canCallLaboratorial) {
        toast.error("Apenas Técnico(a) de Laboratório pode chamar pacientes para exame laboratorial.");
        return;
      }

      statusMutation.mutate({
        id: entry.id,
        status: "chamado",
        successMessage: `Paciente chamado para coleta laboratorial: ${entry.patient_name ?? "Paciente"}.`,
      });
      return;
    }

    if (isClinicalExamEntry(entry)) {
      statusMutation.mutate({
        id: entry.id,
        status: "chamado",
        successMessage: `Paciente chamado: ${entry.patient_name ?? "Paciente"}.`,
        openChartFor: entry,
      });
      return;
    }

    statusMutation.mutate({
      id: entry.id,
      status: "chamado",
      successMessage: `Paciente chamado: ${entry.patient_name ?? "Paciente"}.`,
    });
  }

  function handleCallNextClick() {
    if (nextCallableWaiting && isUltrasoundEntry(nextCallableWaiting)) {
      setConfirmUltrasoundEntry(nextCallableWaiting);
      return;
    }
    callNextMutation.mutate();
  }

  function startVisit(entry: QueueEntryItem) {
    if (isUltrasoundEntry(entry)) {
      setConfirmUltrasoundEntry(entry);
      return;
    }
    if (entry.status === "aguardando" || entry.status === "chamado") {
      statusMutation.mutate({ id: entry.id, status: "em_atendimento" });
    }
    openPatientChart(entry);
  }

  function handleFinalizeClick(entry: QueueEntryItem) {
    // 1. Linked ultrasound exam without report yet -> quick 2-option modal
    if (isPendingImageExam(entry)) {
      setReportFile(null);
      setFinalizeExamEntry(entry);
      return;
    }

    // 2. Laboratorial collection -> finish directly, keeping exam as "Em análise"
    if (entry.service_type === "laboratorial") {
      statusMutation.mutate({
        id: entry.id,
        status: "finalizado",
        successMessage:
          'Coleta finalizada. O exame permanece em Exames e laudos como "Em análise" aguardando o resultado.',
      });
      return;
    }

    // 3. Linked exam without report file (e.g. Clínico) -> finish directly as "Realizado"
    if (entry.exam_result_id && !entry.exam_result?.has_file) {
      statusMutation.mutate({
        id: entry.id,
        status: "finalizado",
        successMessage:
          entry.service_type === "clinico"
            ? 'Atendimento clínico finalizado como "Realizado".'
            : 'Atendimento finalizado como "Realizado".',
      });
      return;
    }

    // 4. Linked exam that already has a report file attached -> finish directly
    if (entry.exam_result_id) {
      statusMutation.mutate({
        id: entry.id,
        status: "finalizado",
        successMessage:
          "Atendimento finalizado. O laudo já está liberado no Portal do Paciente.",
      });
      return;
    }

    // 5. Standard consultation without exam_result_id -> keep existing PIN flow unchanged
    setPinAction({
      label: `Finalizar atendimento de ${entry.patient_name ?? "paciente"}`,
      run: () => statusMutation.mutate({ id: entry.id, status: "finalizado" }),
    });
  }

  const columns: DataColumn<QueueEntryItem>[] = [
    {
      key: "patient",
      label: "Paciente",
      headerClassName: styles.colPatient,
      cellClassName: styles.colPatient,
      render: (r) => {
        const fullName = r.patient_name ?? "Paciente";
        const shortName = formatPatientShortName(fullName, 20);
        const tooltipText = r.notes ? `${fullName} · ${r.notes}` : fullName;
        return (
          <InfoTooltip content={tooltipText}>
            <div className={styles.patientWrap}>
              <Person
                name={shortName}
                fullName={fullName}
                sub={r.notes ?? undefined}
                title={tooltipText}
                className={styles.patientPerson}
              />
            </div>
          </InfoTooltip>
        );
      },
    },
    {
      key: "doctor",
      label: "Médico",
      headerClassName: styles.colDoctor,
      cellClassName: styles.colDoctor,
      render: (r) => {
        const shortDoctor = formatDoctorShortName(r.doctor_name);
        const fullTooltip = formatDoctorTooltip(r.doctor_name, r.doctor_specialty, r.doctor_crm);
        if (!fullTooltip) return <span className={styles.doctorName}>—</span>;
        return (
          <InfoTooltip content={fullTooltip}>
            <span className={styles.doctorName} title={fullTooltip}>
              {shortDoctor}
            </span>
          </InfoTooltip>
        );
      },
    },
    {
      key: "service_type",
      label: "Atendimento",
      headerClassName: styles.colService,
      cellClassName: styles.colService,
      render: (r) => {
        if (r.service_type === "laboratorial" && r.exam_result_id) {
          const examItems = parseExamTitles(r.exam_result?.title);
          return (
            <div className={styles.serviceInline}>
              <span className={styles.serviceTag}>{SERVICE_LABELS[r.service_type]}</span>
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className={cn(
                      styles.examInfoBtn,
                      r.exam_result?.has_file && styles.examInfoBtnReleased,
                    )}
                    aria-label="Ver exames laboratoriais a realizar"
                    title="Ver exames a realizar"
                  >
                    <Info className="h-3.5 w-3.5" />
                  </button>
                </PopoverTrigger>
                <PopoverContent
                  side="right"
                  align="start"
                  sideOffset={8}
                  className={styles.examPopover}
                >
                  <div className={styles.examPopoverHeader}>
                    <span className={styles.examPopoverTitle}>Exames a realizar</span>
                    <span className={styles.examPopoverCount}>{examItems.length}</span>
                  </div>
                  <ul className={styles.examPopoverList}>
                    {examItems.map((name, idx) => (
                      <li key={`${name}-${idx}`} className={styles.examPopoverItem}>
                        <span className={styles.examPopoverDot} aria-hidden="true" />
                        <span>{name}</span>
                      </li>
                    ))}
                  </ul>
                  {r.exam_result?.status && (
                    <div className={styles.examPopoverFooter}>
                      <StatusBadge value={r.exam_result.status} />
                    </div>
                  )}
                </PopoverContent>
              </Popover>
            </div>
          );
        }

        const examTooltip = r.exam_result
          ? `${r.exam_result.category} · ${r.exam_result.title} (${r.exam_result.status})`
          : "Exame vinculado";
        const ultrasoundExamTitle =
          r.service_type === "ultrassom" && r.exam_result_id ? r.exam_result?.title?.trim() : "";

        if (ultrasoundExamTitle) {
          const displayTitle = abbreviateUltrassonografia(ultrasoundExamTitle);
          return (
            <div className={cn(styles.serviceCell, styles.serviceCellFull)}>
              <InfoTooltip content={examTooltip}>
                <span
                  className={cn(
                    styles.examPill,
                    styles.examPillFull,
                    r.exam_result?.has_file && styles.examPillReleased,
                  )}
                  title={examTooltip}
                >
                  <FileText className="h-3 w-3 shrink-0 mt-0.5" />
                  <span className={styles.examPillTextFull}>{displayTitle}</span>
                </span>
              </InfoTooltip>
            </div>
          );
        }

        return (
          <div className={styles.serviceCell}>
            <span className={styles.serviceTag}>
              {abbreviateUltrassonografia(SERVICE_LABELS[r.service_type])}
            </span>
            {r.exam_result_id && (
              <InfoTooltip content={examTooltip}>
                <span
                  className={cn(
                    styles.examPill,
                    r.exam_result?.has_file && styles.examPillReleased,
                  )}
                  title={examTooltip}
                >
                  <FileText className="h-3 w-3 shrink-0" />
                  <span className={styles.examPillText}>
                    {abbreviateUltrassonografia(r.exam_result?.title) || "Exame vinculado"}
                  </span>
                </span>
              </InfoTooltip>
            )}
          </div>
        );
      },
    },
    {
      key: "priority",
      label: "Prioridade",
      headerClassName: styles.colCompact,
      cellClassName: styles.colCompact,
      render: (r) => <StatusBadge value={PRIORITY_LABELS[r.priority]} />,
    },
    {
      key: "status",
      label: "Status",
      headerClassName: styles.colCompact,
      cellClassName: styles.colCompact,
      render: (r) => <StatusBadge value={STATUS_LABELS[r.status]} />,
    },
  ];

  return (
    <ClinicLayout active="queue" title="Fila de Atendimento">
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className={styles.container}
      >
        <PageHeader
          title="Fila de Atendimento"
          subtitle="Acompanhe os pacientes enviados pelo cadastro de exames, chame o próximo por prioridade e finalize atendimentos"
          action={
            <Button
              variant="outline"
              className={styles.callNextBtn}
              disabled={callNextMutation.isPending || !nextCallableWaiting}
              onClick={handleCallNextClick}
            >
              {callNextMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Megaphone className="h-4 w-4" />
              )}
              Chamar próximo
            </Button>
          }
        />

        <div className={styles.kpiGrid}>
          <div className={styles.kpiCard}>
            <div>
              <span className={styles.kpiLabel}>Aguardando</span>
              <strong className={styles.kpiValue}>{waitingCount}</strong>
            </div>
            <div className={styles.kpiIcon}>
              <Clock3 className="h-4 w-4" />
            </div>
          </div>
          <div className={`${styles.kpiCard} ${styles.kpiCardActive}`}>
            <div>
              <span className={styles.kpiLabel}>Em atendimento</span>
              <strong className={`${styles.kpiValue} ${styles.kpiValuePrimary}`}>
                {activeCount}
              </strong>
            </div>
            <div className={styles.kpiIcon}>
              <UserCheck className="h-4 w-4" />
            </div>
          </div>
          <div className={styles.kpiCard}>
            <div>
              <span className={styles.kpiLabel}>Finalizados hoje</span>
              <strong className={styles.kpiValue}>{doneCount}</strong>
            </div>
            <div className={styles.kpiIcon}>
              <CheckCircle2 className="h-4 w-4" />
            </div>
          </div>
        </div>

        <div className={styles.tabsRow}>
          <Tabs
            value={tab}
            onValueChange={(v) => setTab(v as "aguardando" | "em_atendimento" | "finalizados")}
          >
            <TabsList className={styles.tabsList}>
              <TabsTrigger value="aguardando">Aguardando ({waitingCount})</TabsTrigger>
              <TabsTrigger value="em_atendimento">Em Atendimento ({activeCount})</TabsTrigger>
              <TabsTrigger value="finalizados">Finalizados ({doneCount})</TabsTrigger>
            </TabsList>
          </Tabs>
        </div>

        <section className={styles.panel}>
          <div className={styles.toolbar}>
            <div className={styles.searchWrap}>
              <Search className={styles.searchIcon} />
              <Input
                placeholder="Buscar paciente ou exame na fila…"
                className={styles.searchInput}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

            {clinic.role !== "medico" && (
              <div className={styles.selectFilter}>
                <Select value={doctorFilter} onValueChange={setDoctorFilter}>
                  <SelectTrigger aria-label="Filtrar por médico">
                    <SelectValue placeholder="Todos os médicos" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">Todos os médicos</SelectItem>
                    {doctors.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {String(d["full_name"])}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>

          <TooltipProvider delayDuration={180}>
            <DataTable
              rows={filtered}
              columns={columns}
              loading={queueQuery.isPending}
              tableClassName={styles.queueTable}
              primaryAction={(entry) => {
                if (entry.status === "aguardando") {
                  return (
                    <div className={styles.actionGroup}>
                      {canCallEntry(entry) && (
                        <Button
                          size="sm"
                          variant="outline"
                          className={styles.actionBtn}
                          disabled={statusMutation.isPending}
                          onClick={() => handleCallEntry(entry)}
                        >
                          <Megaphone className="h-3.5 w-3.5" />
                          Chamar
                        </Button>
                      )}
                      {canOpenVisit && !entry.exam_result_id && isClinicalExamEntry(entry) && (
                        <Button
                          size="sm"
                          className={styles.actionBtn}
                          onClick={() => startVisit(entry)}
                        >
                          <ClipboardPlus className="h-3.5 w-3.5" />
                          Atender
                        </Button>
                      )}
                      {entry.exam_result_id && (
                        <Button
                          size="sm"
                          className={styles.actionBtn}
                          disabled={statusMutation.isPending}
                          onClick={() => handleFinalizeClick(entry)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Finalizar
                        </Button>
                      )}
                    </div>
                  );
                }
                if (entry.status === "chamado" || entry.status === "em_atendimento") {
                  return (
                    <div className={styles.actionGroup}>
                      {canOpenVisit && isClinicalExamEntry(entry) && (
                        <Button
                          size="sm"
                          variant={entry.exam_result_id ? "outline" : "default"}
                          className={styles.actionBtn}
                          onClick={() => startVisit(entry)}
                        >
                          <ClipboardPlus className="h-3.5 w-3.5" />
                          Abrir Ficha
                        </Button>
                      )}
                      {(entry.exam_result_id || isUltrasoundEntry(entry)) && (
                        <Button
                          size="sm"
                          className={styles.actionBtn}
                          disabled={statusMutation.isPending}
                          onClick={() => handleFinalizeClick(entry)}
                        >
                          <CheckCircle2 className="h-3.5 w-3.5" />
                          Finalizar
                        </Button>
                      )}
                    </div>
                  );
                }
                if (entry.status === "finalizado" && canViewClinicalDocuments) {
                  return (
                    <div className={styles.actionGroup}>
                      <Button
                        size="sm"
                        variant="outline"
                        className={styles.actionBtn}
                        onClick={() => openClinicalDocuments(entry)}
                      >
                        <FilePenLine className="h-3.5 w-3.5" />
                        Receituário e Docs
                      </Button>
                    </div>
                  );
                }
                return null;
              }}
              menuActions={(entry) => {
                const actions: RowMenuAction<QueueEntryItem>[] = [];
                if (entry.status !== "finalizado") {
                  if (canOpenVisit && isClinicalExamEntry(entry)) {
                    actions.push({
                      label: "Iniciar / abrir prontuário",
                      icon: ClipboardPlus,
                      onClick: () => startVisit(entry),
                    });
                  }
                  actions.push({
                    label:
                      entry.exam_result_id || isUltrasoundEntry(entry)
                        ? "Finalizar atendimento"
                        : "Finalizar atendimento (PIN)",
                    icon: CheckCircle2,
                    onClick: () => handleFinalizeClick(entry),
                  });
                  actions.push({
                    label: "Marcar ausente",
                    icon: UserX,
                    destructive: true,
                    separatorBefore: true,
                    onClick: () => statusMutation.mutate({ id: entry.id, status: "ausente" }),
                  });
                }
                if (canRemoveFromQueue) {
                  actions.push({
                    label: "Remover da fila",
                    icon: Trash2,
                    destructive: true,
                    separatorBefore: false,
                    onClick: () => setEntryToRemove(entry),
                  });
                }
                return actions;
              }}
              empty={
                <EmptyState
                  icon={ListOrdered}
                  title="Fila vazia nesta aba"
                  description="A fila é preenchida automaticamente ao cadastrar novos exames em Exames e Laudos."
                  action={
                    <Button size="sm" variant="outline" asChild>
                      <Link to="/$module" params={{ module: "resultados" }}>
                        Ir para Exames e Laudos
                      </Link>
                    </Button>
                  }
                />
              }
            />
          </TooltipProvider>
        </section>

        {/* Smart Finalization Dialog for Linked Ultrasound Exams */}
        <Dialog
          open={Boolean(finalizeExamEntry)}
          onOpenChange={(open) => {
            if (!open && !finalizeWithReportMutation.isPending) {
              closeFinalizeDialog();
            }
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Finalizar atendimento de ultrassonografia</DialogTitle>
              <DialogDescription>
                Finalize como Realizado (entrega presencial) ou anexe agora o arquivo digital para
                deixar Disponível no Portal do Paciente.
              </DialogDescription>
            </DialogHeader>

            {finalizeExamEntry && (
              <div className={styles.finalizeBody}>
                <div className={styles.finalizeSummary}>
                  <div className={styles.finalizeSummaryTop}>
                    <span className={styles.serviceTag}>
                      {finalizeExamEntry.exam_result?.category ??
                        SERVICE_LABELS[finalizeExamEntry.service_type]}
                    </span>
                    <StatusBadge value={finalizeExamEntry.exam_result?.status ?? "Aguardando"} />
                  </div>
                  <strong className={styles.finalizePatient}>
                    {finalizeExamEntry.patient_name ?? "Paciente"}
                  </strong>
                  <p className={styles.finalizeExamTitle}>
                    {finalizeExamEntry.exam_result?.title ?? "Exame vinculado"}
                  </p>
                </div>

                <div className={styles.field}>
                  <Label>Laudo do exame (opcional para finalizar agora)</Label>
                  <div
                    role="button"
                    tabIndex={0}
                    className={cn(
                      styles.reportDropzone,
                      draggingReport && styles.reportDropzoneDragging,
                      reportFile && styles.reportDropzoneSelected,
                    )}
                    onClick={() => reportInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        reportInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDraggingReport(true);
                    }}
                    onDragLeave={() => setDraggingReport(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDraggingReport(false);
                      pickReportFile(e.dataTransfer.files?.[0] ?? null);
                    }}
                  >
                    <input
                      ref={reportInputRef}
                      type="file"
                      accept="application/pdf,image/jpeg,image/png"
                      className={styles.hiddenFileInput}
                      onChange={(e) => pickReportFile(e.target.files?.[0] ?? null)}
                    />
                    <div className={styles.dropzoneContent}>
                      {reportFile ? (
                        <FileCheck2 className="h-5 w-5 shrink-0 text-primary" />
                      ) : (
                        <FileUp className="h-5 w-5 shrink-0 text-muted-foreground" />
                      )}
                      <div className={styles.dropzoneText}>
                        <span className={styles.dropzoneTitle}>
                          {reportFile
                            ? reportFile.name
                            : "Clique ou arraste o arquivo do laudo aqui"}
                        </span>
                        <span className={styles.dropzoneHint}>
                          {reportFile
                            ? `${formatFileSize(reportFile.size)} · Pronto para liberar no Portal do Paciente`
                            : "PDF, JPG ou PNG · até 10 MB"}
                        </span>
                      </div>
                    </div>

                    {reportFile && (
                      <button
                        type="button"
                        aria-label="Remover arquivo selecionado"
                        className={styles.clearFileBtn}
                        onClick={(e) => {
                          e.stopPropagation();
                          setReportFile(null);
                          if (reportInputRef.current) reportInputRef.current.value = "";
                        }}
                      >
                        <X className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                </div>

                <div className={styles.finalizeFooter}>
                  <Button
                    type="button"
                    variant={reportFile ? "outline" : "default"}
                    disabled={finalizeWithReportMutation.isPending}
                    onClick={() =>
                      finalizeWithReportMutation.mutate({
                        entry: finalizeExamEntry,
                        file: null,
                      })
                    }
                  >
                    {finalizeWithReportMutation.isPending && !reportFile ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" />
                    )}
                    Finalizar como Realizado
                  </Button>
                  <Button
                    type="button"
                    variant={reportFile ? "default" : "outline"}
                    disabled={!reportFile || finalizeWithReportMutation.isPending}
                    onClick={() =>
                      finalizeWithReportMutation.mutate({
                        entry: finalizeExamEntry,
                        file: reportFile,
                      })
                    }
                  >
                    {finalizeWithReportMutation.isPending && Boolean(reportFile) ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <Upload className="h-4 w-4" />
                    )}
                    Anexar e enviar agora
                  </Button>
                </div>
              </div>
            )}
          </DialogContent>
        </Dialog>

        <ConfirmDialog
          open={Boolean(confirmUltrasoundEntry)}
          onOpenChange={(open) => {
            if (!open && !statusMutation.isPending) {
              setConfirmUltrasoundEntry(null);
            }
          }}
          title="Confirmar atendimento de ultrassonografia?"
          description={
            confirmUltrasoundEntry ? (
              <>
                Confirma que <strong>{confirmUltrasoundEntry.patient_name ?? "o paciente"}</strong>{" "}
                já foi atendido(a) para{" "}
                <strong>
                  {confirmUltrasoundEntry.exam_result?.title ?? "Ultrassonografia"}
                </strong>
                ?
                <br />O atendimento será concluído na fila e o status do exame passará para{" "}
                <strong>Realizado</strong>.
              </>
            ) : (
              ""
            )
          }
          confirmLabel="Confirmar atendimento"
          loading={statusMutation.isPending}
          onConfirm={() => {
            if (confirmUltrasoundEntry) {
              statusMutation.mutate(
                {
                  id: confirmUltrasoundEntry.id,
                  status: "finalizado",
                  successMessage:
                    'Atendimento confirmado! O exame passou para "Realizado" na aba Anexar Resultados.',
                },
                {
                  onSuccess: () => setConfirmUltrasoundEntry(null),
                },
              );
            }
          }}
        />

        <ConfirmDialog
          open={Boolean(entryToRemove)}
          onOpenChange={(open) => {
            if (!open && !removeMutation.isPending) {
              setEntryToRemove(null);
            }
          }}
          title="Remover paciente da fila?"
          description={
            entryToRemove?.exam_result_id ? (
              <>
                Deseja remover {entryToRemove.patient_name ?? "este paciente"} da fila de
                atendimento?
                <br />O lançamento financeiro vinculado a este atendimento também será removido do
                caixa.
              </>
            ) : (
              `Deseja remover ${entryToRemove?.patient_name ?? "este paciente"} da fila de atendimento?`
            )
          }
          confirmLabel="Remover da fila"
          destructive
          loading={removeMutation.isPending}
          onConfirm={() => {
            if (entryToRemove) {
              removeMutation.mutate(entryToRemove);
            }
          }}
        />

        <PinConfirmDialog
          open={Boolean(pinAction)}
          onOpenChange={(open) => !open && setPinAction(null)}
          mode="verify"
          description={pinAction?.label ?? "Confirme com seu PIN rápido para concluir."}
          onVerified={() => {
            pinAction?.run();
            setPinAction(null);
          }}
        />
      </motion.div>
    </ClinicLayout>
  );
}
