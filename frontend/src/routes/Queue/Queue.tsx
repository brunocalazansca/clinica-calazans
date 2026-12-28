import { useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import {
  CheckCircle2,
  ClipboardPlus,
  Clock3,
  ListOrdered,
  Loader2,
  Megaphone,
  Plus,
  Search,
  ShieldAlert,
  UserCheck,
  UserX,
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
import { Textarea } from "@/components/Textarea/Textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/Select/Select";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/Sheet/Sheet";
import { Tabs, TabsList, TabsTrigger } from "@/components/Tabs/Tabs";
import { PinConfirmDialog } from "@/components/PinConfirmDialog/PinConfirmDialog";
import { clinicHead } from "@/lib/clinic-head";
import { enforceModuleAccess, requireAuth, useClinic, useLookupTable } from "@/lib/clinic-query";
import { useDebounce } from "@/hooks/useDebounce";
import { hasCapability } from "@/lib/permissions";
import {
  queueService,
  type QueueEntryItem,
  type QueuePriority,
  type QueueServiceType,
  type QueueStatus,
} from "@/services/queueService";
import styles from "./Queue.module.scss";

export const Route = createFileRoute("/queue")({
  beforeLoad: requireAuth,
  loader: ({ context }) => enforceModuleAccess(context.queryClient, "queue"),
  head: () =>
    clinicHead("Fila de Atendimento", "Gerencie a ordem de chamada e inicie atendimentos."),
  pendingComponent: () => <LoadingSkeleton variant="page" />,
  component: QueuePage,
});

const SERVICE_LABELS: Record<QueueServiceType, string> = {
  consulta: "Consulta",
  ultrassom: "Ultrassom",
  endoscopia: "Endoscopia",
  colonoscopia: "Colonoscopia",
  laboratorial: "Laboratorial",
};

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

function QueuePage() {
  const clinic = useClinic();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [tab, setTab] = useState<"aguardando" | "em_atendimento" | "finalizados">("aguardando");
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 300);
  const [doctorFilter, setDoctorFilter] = useState("all");
  const [sheetOpen, setSheetOpen] = useState(false);

  const [patientId, setPatientId] = useState("");
  const [doctorId, setDoctorId] = useState("");
  const [serviceType, setServiceType] = useState<QueueServiceType>("consulta");
  const [priority, setPriority] = useState<QueuePriority>("normal");
  const [notes, setNotes] = useState("");

  const [pinAction, setPinAction] = useState<{ label: string; run: () => void } | null>(null);
  const canOpenVisit = hasCapability(clinic.role, "canOpenVisitFromQueue");

  const doctors = useLookupTable("doctors", clinic.role !== "paciente");
  const patients = useLookupTable("patients", clinic.role !== "paciente" && sheetOpen);

  const queueQuery = useQuery({
    queryKey: ["clinical-queue"],
    queryFn: () => queueService.list(),
    staleTime: 20_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });

  const enqueueMutation = useMutation({
    mutationFn: () => {
      const pat = patients.find((p) => p.id === patientId);
      const doc = doctors.find((d) => d.id === doctorId);
      return queueService.enqueue({
        patient_id: patientId,
        doctor_id: doctorId,
        service_type: serviceType,
        priority,
        notes: notes.trim() || null,
        patient_name: String(pat?.["full_name"] ?? "Paciente"),
        doctor_name: String(doc?.["full_name"] ?? "Médico"),
        doctor_specialty: String(doc?.["specialty"] ?? ""),
      });
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["clinical-queue"] });
      toast.success("Paciente adicionado à fila de atendimento.");
      setSheetOpen(false);
      setPatientId("");
      setDoctorId("");
      setServiceType("consulta");
      setPriority("normal");
      setNotes("");
    },
    onError: (err) => toast.error(err.message),
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: QueueStatus }) =>
      queueService.updateStatus(id, { status }),
    onSuccess: (updated) => {
      void queryClient.invalidateQueries({ queryKey: ["clinical-queue"] });
      toast.success(`Status atualizado para "${STATUS_LABELS[updated.status]}".`);
    },
    onError: (err) => toast.error(err.message),
  });

  const callNextMutation = useMutation({
    mutationFn: () => queueService.callNext(doctorFilter !== "all" ? doctorFilter : undefined),
    onSuccess: (called) => {
      void queryClient.invalidateQueries({ queryKey: ["clinical-queue"] });
      toast.success(`Paciente chamado: ${called.patient_name ?? "Paciente"}.`);
      setTab("em_atendimento");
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
        if (
          debouncedSearch &&
          !String(entry.patient_name ?? "")
            .toLowerCase()
            .includes(debouncedSearch.toLowerCase())
        ) {
          return false;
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

  function startVisit(entry: QueueEntryItem) {
    if (entry.status === "aguardando" || entry.status === "chamado") {
      statusMutation.mutate({ id: entry.id, status: "em_atendimento" });
    }
    void navigate({
      to: "/visits",
      search: {
        queueEntryId: entry.id,
        patientId: entry.patient_id,
        doctorId: entry.doctor_id,
      },
    });
  }

  const columns: DataColumn<QueueEntryItem>[] = [
    {
      key: "patient",
      label: "Paciente",
      render: (r) => <Person name={r.patient_name ?? "Paciente"} sub={r.notes ?? undefined} />,
    },
    {
      key: "doctor",
      label: "Médico",
      render: (r) => r.doctor_name ?? "—",
    },
    {
      key: "service_type",
      label: "Atendimento",
      render: (r) => <span className={styles.serviceTag}>{SERVICE_LABELS[r.service_type]}</span>,
    },
    {
      key: "priority",
      label: "Prioridade",
      render: (r) => <StatusBadge value={PRIORITY_LABELS[r.priority]} />,
    },
    {
      key: "status",
      label: "Status",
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
          subtitle="Organize a ordem de chegada por prioridade, chame o próximo paciente e abra o prontuário"
          secondaryAction={
            <Button
              variant="outline"
              className={styles.callNextBtn}
              disabled={callNextMutation.isPending || waitingCount === 0}
              onClick={() => callNextMutation.mutate()}
            >
              {callNextMutation.isPending ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <Megaphone className="h-4 w-4" />
              )}
              Chamar próximo
            </Button>
          }
          action={
            <Button onClick={() => setSheetOpen(true)}>
              <Plus className="h-4 w-4" />
              Adicionar à fila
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
                placeholder="Buscar paciente na fila…"
                className={styles.searchInput}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>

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
          </div>

          <DataTable
            rows={filtered}
            columns={columns}
            loading={queueQuery.isPending}
            primaryAction={(entry) => {
              if (entry.status === "aguardando") {
                return (
                  <div className={styles.actionGroup}>
                    <Button
                      size="xs"
                      variant="outline"
                      disabled={statusMutation.isPending}
                      onClick={() => statusMutation.mutate({ id: entry.id, status: "chamado" })}
                    >
                      <Megaphone className="h-3.5 w-3.5" />
                      Chamar
                    </Button>
                    {canOpenVisit && (
                      <Button size="xs" onClick={() => startVisit(entry)}>
                        <ClipboardPlus className="h-3.5 w-3.5" />
                        Atender
                      </Button>
                    )}
                  </div>
                );
              }
              if ((entry.status === "chamado" || entry.status === "em_atendimento") && canOpenVisit) {
                return (
                  <Button size="xs" onClick={() => startVisit(entry)}>
                    <ClipboardPlus className="h-3.5 w-3.5" />
                    Abrir Ficha
                  </Button>
                );
              }
              return null;
            }}
            menuActions={(entry) => {
              const actions: RowMenuAction<QueueEntryItem>[] = [];
              if (entry.status !== "finalizado") {
                if (canOpenVisit) {
                  actions.push({
                    label: "Iniciar / abrir prontuário",
                    icon: ClipboardPlus,
                    onClick: () => startVisit(entry),
                  });
                }
                actions.push({
                  label: "Finalizar atendimento (PIN)",
                  icon: CheckCircle2,
                  onClick: () =>
                    setPinAction({
                      label: `Finalizar atendimento de ${entry.patient_name ?? "paciente"}`,
                      run: () => statusMutation.mutate({ id: entry.id, status: "finalizado" }),
                    }),
                });
                actions.push({
                  label: "Marcar ausente",
                  icon: UserX,
                  destructive: true,
                  separatorBefore: true,
                  onClick: () => statusMutation.mutate({ id: entry.id, status: "ausente" }),
                });
              }
              return actions;
            }}
            empty={
              <EmptyState
                icon={ListOrdered}
                title="Fila vazia nesta aba"
                description="Adicione pacientes à fila ou alterne entre Aguardando, Em Atendimento e Finalizados."
                action={
                  <Button size="sm" onClick={() => setSheetOpen(true)}>
                    <Plus className="h-4 w-4" />
                    Adicionar à fila
                  </Button>
                }
              />
            }
          />
        </section>

        <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Adicionar à fila</SheetTitle>
              <SheetDescription>
                Registre a chegada do paciente e defina o tipo de atendimento e prioridade.
              </SheetDescription>
            </SheetHeader>

            <form
              className={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                if (!patientId || !doctorId) {
                  toast.error("Selecione o paciente e o médico.");
                  return;
                }
                enqueueMutation.mutate();
              }}
            >
              <div className={styles.field}>
                <Label>Paciente</Label>
                <Select value={patientId} onValueChange={setPatientId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o paciente" />
                  </SelectTrigger>
                  <SelectContent>
                    {patients.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        {String(p["full_name"])}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className={styles.field}>
                <Label>Médico responsável</Label>
                <Select value={doctorId} onValueChange={setDoctorId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Selecione o médico" />
                  </SelectTrigger>
                  <SelectContent>
                    {doctors.map((d) => (
                      <SelectItem key={d.id} value={d.id}>
                        {String(d["full_name"])} · {String(d["specialty"])}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className={styles.field}>
                <Label>Tipo de atendimento</Label>
                <Select
                  value={serviceType}
                  onValueChange={(v) => setServiceType(v as QueueServiceType)}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {Object.entries(SERVICE_LABELS).map(([k, label]) => (
                      <SelectItem key={k} value={k}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className={styles.field}>
                <Label>Prioridade</Label>
                <Select value={priority} onValueChange={(v) => setPriority(v as QueuePriority)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="normal">Normal</SelectItem>
                    <SelectItem value="prioritario">Prioritário</SelectItem>
                    <SelectItem value="urgente">Urgente</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className={styles.field}>
                <Label htmlFor="queue-notes">Observações da recepção</Label>
                <Textarea
                  id="queue-notes"
                  rows={3}
                  placeholder="Ex.: jejum confirmado, guia autorizada, acompanhante…"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>

              <div className={styles.formFooter}>
                <Button type="button" variant="outline" onClick={() => setSheetOpen(false)}>
                  Cancelar
                </Button>
                <Button type="submit" disabled={enqueueMutation.isPending}>
                  {enqueueMutation.isPending && <Loader2 className="h-4 w-4 animate-spin" />}
                  Confirmar entrada
                </Button>
              </div>
            </form>
          </SheetContent>
        </Sheet>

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
