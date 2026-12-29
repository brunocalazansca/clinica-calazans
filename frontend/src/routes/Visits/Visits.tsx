import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { z } from "zod";
import {
  BookOpenText,
  CheckCircle2,
  ClipboardList,
  Download,
  Eye,
  FilePenLine,
  Loader2,
  Plus,
  Printer,
  Save,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { ClinicLayout } from "@/components/ClinicLayout/ClinicLayout";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { EmptyState } from "@/components/EmptyState/EmptyState";
import { LoadingSkeleton } from "@/components/LoadingSkeleton/LoadingSkeleton";
import { StatusBadge } from "@/components/StatusBadge/StatusBadge";
import { Button } from "@/components/Button/Button";
import { Input } from "@/components/Input/Input";
import { DateInput } from "@/components/DateInput/DateInput";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/Dialog/Dialog";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/Tabs/Tabs";
import { getExamFileUrl } from "@/lib/api";
import { clinicHead } from "@/lib/clinic-head";
import { today } from "@/lib/clinic";
import { formatDateBr } from "@/lib/date";
import { formatDoctorCrm } from "@/lib/clinic-identity";
import { clinicalDocumentPdf, clinicalVisitPdf } from "@/lib/clinic-pdf";
import {
  enforceModuleAccess,
  requireAuth,
  STATIC_CATALOG_STALE_TIME,
  useClinic,
  useLookupTable,
} from "@/lib/clinic-query";
import { hasCapability } from "@/lib/permissions";
import { clinicalDocumentsService } from "@/services/clinicalDocumentsService";
import { visitsService, type ClinicalVisitItem } from "@/services/visitsService";
import { protocolsService, type ClinicalProtocolItem } from "@/services/protocolsService";
import styles from "./Visits.module.scss";

export const Route = createFileRoute("/visits")({
  validateSearch: z.object({
    queueEntryId: z.string().optional(),
    patientId: z.string().optional(),
    doctorId: z.string().optional(),
    visitId: z.string().optional(),
  }),
  beforeLoad: requireAuth,
  loader: ({ context }) => enforceModuleAccess(context.queryClient, "visits"),
  head: () =>
    clinicHead("Prontuários", "Atendimento clínico objetivo com histórico do paciente ao lado."),
  pendingComponent: () => <LoadingSkeleton variant="page" />,
  component: VisitsPage,
});

const VISIT_STATUS_LABEL: Record<string, string> = {
  rascunho: "Rascunho",
  finalizado: "Finalizado",
  em_revisao: "Em revisão",
};

const DOC_TYPE_LABELS: Record<string, string> = {
  receituario: "Receituário Simples",
  receituario_controle_especial: "Receituário de Controle Especial",
  atestado: "Atestado Médico",
  atestado_comparecimento: "Atestado de Comparecimento",
  laudo: "Laudo Clínico",
  encaminhamento: "Encaminhamento",
  solicitacao_exame: "Solicitação de Exame",
};

function VisitsPage() {
  const clinic = useClinic();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const canEditVisits = hasCapability(clinic.role, "canEditClinicalVisits");
  const isDoctorRole = clinic.role === "medico";

  const patients = useLookupTable("patients", clinic.role !== "paciente");
  const doctors = useLookupTable("doctors", clinic.role !== "paciente");

  const ownDoctor = useMemo(
    () =>
      isDoctorRole
        ? doctors.find((d) => String(d["user_id"] ?? "") === clinic.userId) ?? null
        : null,
    [isDoctorRole, doctors, clinic.userId],
  );

  const [editingId, setEditingId] = useState<string | null>(search.visitId ?? null);
  const [viewingVisit, setViewingVisit] = useState<ClinicalVisitItem | null>(null);
  const [patientId, setPatientId] = useState(search.patientId ?? "");
  const [doctorId, setDoctorId] = useState(search.doctorId ?? "");
  const [queueEntryId, setQueueEntryId] = useState<string | null>(search.queueEntryId ?? null);
  const [visitDate, setVisitDate] = useState(today());
  const [chiefComplaint, setChiefComplaint] = useState("");
  const [anamnesis, setAnamnesis] = useState("");
  const [physicalExam, setPhysicalExam] = useState("");
  const [diagnosis, setDiagnosis] = useState("");
  const [conduct, setConduct] = useState("");
  const [status, setStatus] = useState<"rascunho" | "finalizado" | "em_revisao">("rascunho");

  const [protocolDialogOpen, setProtocolDialogOpen] = useState(false);
  const [protocolQuery, setProtocolQuery] = useState("");
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  useEffect(() => {
    if (search.patientId) setPatientId(search.patientId);
    if (search.doctorId && !ownDoctor) setDoctorId(search.doctorId);
    if (search.queueEntryId) setQueueEntryId(search.queueEntryId);
  }, [search.doctorId, search.patientId, search.queueEntryId, ownDoctor]);

  useEffect(() => {
    if (!patientId && patients[0]?.id) setPatientId(patients[0].id);
  }, [patientId, patients]);

  useEffect(() => {
    if (ownDoctor) {
      setDoctorId(ownDoctor.id);
    } else if (!doctorId && doctors[0]?.id) {
      setDoctorId(doctors[0].id);
    }
  }, [ownDoctor, doctorId, doctors]);

  const historyQuery = useQuery({
    queryKey: ["patient-clinical-history", patientId, clinic.role, clinic.userId],
    enabled: Boolean(patientId),
    queryFn: () => visitsService.getPatientHistory(patientId),
  });

  const protocolsQuery = useQuery({
    queryKey: ["clinical-protocols", "active"],
    enabled: canEditVisits && protocolDialogOpen,
    staleTime: STATIC_CATALOG_STALE_TIME,
    queryFn: () => protocolsService.list({ active: true }),
  });

  // In demo mode, mirror the backend doctor-only scoping on patient history
  const history = useMemo(() => {
    const raw = historyQuery.data;
    if (!raw) return undefined;
    if (clinic.demo && isDoctorRole && ownDoctor) {
      return {
        ...raw,
        visits: raw.visits.filter((v) => v.doctor_id === ownDoctor.id),
        documents: raw.documents.filter((d) => d.doctor_id === ownDoctor.id),
        exams: raw.exams.filter((e) => e.doctor_id === ownDoctor.id),
      };
    }
    return raw;
  }, [historyQuery.data, clinic.demo, isDoctorRole, ownDoctor]);

  // For read-only users (admin/recepcao), automatically select the most recent consultation of the chosen patient
  useEffect(() => {
    if (canEditVisits) return;
    const list = history?.visits ?? [];
    if (list.length === 0) {
      setViewingVisit(null);
      return;
    }
    if (!viewingVisit || !list.some((v) => v.id === viewingVisit.id)) {
      setViewingVisit(list[0] ?? null);
    }
  }, [canEditVisits, history?.visits, viewingVisit]);

  const saveMutation = useMutation({
    mutationFn: (targetStatus: "rascunho" | "finalizado") => {
      const pat = patients.find((p) => p.id === patientId);
      const effectiveDoctorId = ownDoctor?.id ?? doctorId;
      const doc = doctors.find((d) => d.id === effectiveDoctorId);
      const payload = {
        patient_id: patientId,
        doctor_id: effectiveDoctorId,
        queue_entry_id: queueEntryId,
        visit_date: visitDate,
        chief_complaint: chiefComplaint.trim() || null,
        anamnesis: anamnesis.trim() || null,
        physical_exam: physicalExam.trim() || null,
        diagnosis: diagnosis.trim() || null,
        conduct: conduct.trim() || null,
        status: targetStatus,
        patient_name: String(pat?.["full_name"] ?? "Paciente"),
        doctor_name: String(doc?.["full_name"] ?? "Médico"),
        doctor_crm: String(doc?.["crm"] ?? ""),
      };

      if (editingId) {
        return visitsService.update(editingId, payload);
      }
      return visitsService.create(payload);
    },
    onSuccess: (saved) => {
      setEditingId(saved.id);
      setStatus(saved.status);
      void queryClient.invalidateQueries({ queryKey: ["patient-clinical-history", patientId] });
      void queryClient.invalidateQueries({ queryKey: ["clinical-queue"] });
      void queryClient.invalidateQueries({ queryKey: ["clinical-visits"] });
      toast.success(
        saved.status === "finalizado"
          ? "Atendimento finalizado e registrado no prontuário."
          : "Rascunho de prontuário salvo.",
      );
    },
    onError: (err) => toast.error(err.message),
  });

  if (clinic.role === "paciente") {
    return (
      <ClinicLayout active="visits" title="Prontuários">
        <section className={styles.restrictedCard}>
          <EmptyState
            icon={ShieldAlert}
            title="Acesso restrito"
            description="O prontuário clínico é exclusivo para médicos e equipe autorizada."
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

  function loadVisitIntoForm(visit: ClinicalVisitItem) {
    setEditingId(visit.id);
    setPatientId(visit.patient_id);
    setDoctorId(ownDoctor?.id ?? visit.doctor_id);
    setQueueEntryId(visit.queue_entry_id);
    setVisitDate(visit.visit_date);
    setChiefComplaint(visit.chief_complaint ?? "");
    setAnamnesis(visit.anamnesis ?? "");
    setPhysicalExam(visit.physical_exam ?? "");
    setDiagnosis(visit.diagnosis ?? "");
    setConduct(visit.conduct ?? "");
    setStatus(visit.status);
  }

  function resetNewVisit() {
    setEditingId(null);
    setQueueEntryId(null);
    setVisitDate(today());
    setChiefComplaint("");
    setAnamnesis("");
    setPhysicalExam("");
    setDiagnosis("");
    setConduct("");
    setStatus("rascunho");
  }

  function applyProtocol(protocol: ClinicalProtocolItem) {
    setAnamnesis((prev) =>
      prev
        ? `${prev}\n\n[${protocol.title}]\n${protocol.content_template}`
        : protocol.content_template,
    );
    if (!conduct.trim()) {
      setConduct(`Protocolo aplicado: ${protocol.title}`);
    }
    setProtocolDialogOpen(false);
    toast.success(`Protocolo "${protocol.title}" aplicado ao atendimento.`);
  }

  async function handlePrintVisit(visit: ClinicalVisitItem) {
    setBusyActionId(`visit-${visit.id}`);
    try {
      await clinicalVisitPdf({
        patientName: history?.patient.full_name ?? visit.patient_name ?? "Paciente",
        patientCpf: history?.patient.cpf ?? null,
        visitDate: visit.visit_date,
        statusLabel: VISIT_STATUS_LABEL[visit.status] ?? visit.status,
        doctorName: visit.doctor_name ?? "Médico Responsável",
        doctorCrm: visit.doctor_crm ?? null,
        chiefComplaint: visit.chief_complaint,
        anamnesis: visit.anamnesis,
        physicalExam: visit.physical_exam,
        diagnosis: visit.diagnosis,
        conduct: visit.conduct,
      });
      toast.success("PDF do prontuário gerado com sucesso.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível gerar o PDF do prontuário.");
    } finally {
      setBusyActionId(null);
    }
  }

  async function handlePrintDocument(docId: string) {
    setBusyActionId(`doc-${docId}`);
    try {
      const payload = await clinicalDocumentsService.getPdfPayload(docId);
      await clinicalDocumentPdf({
        type: payload.document.type,
        title: payload.document.title,
        typeLabel: DOC_TYPE_LABELS[payload.document.type] ?? payload.document.type,
        content: payload.document.content,
        issuedAt: payload.document.issued_at,
        pdfSettings: payload.document.pdf_settings ?? null,
        clinic: {
          name: payload.clinic.name,
          subtitle: payload.clinic.subtitle,
          phone: payload.clinic.phone,
          ...(payload.clinic.phones ? { phones: payload.clinic.phones } : {}),
          ...(payload.clinic.address ? { address: payload.clinic.address } : {}),
          ...(payload.clinic.city_uf ? { cityUf: payload.clinic.city_uf } : {}),
        },
        patientName: payload.patient.full_name ?? "Paciente",
        patientCpf: payload.patient.cpf ?? null,
        doctorName: payload.doctor.full_name ?? "Médico",
        doctorCrm: payload.doctor.crm ?? null,
        doctorSpecialty: payload.doctor.specialty ?? null,
      });
      toast.success("PDF do documento baixado com sucesso.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao gerar PDF do documento.");
    } finally {
      setBusyActionId(null);
    }
  }

  async function handleOpenExam(examId: string, download: boolean) {
    if (clinic.demo) {
      toast.info("Modo demonstração: visualização de laudo disponível no ambiente conectado.");
      return;
    }
    setBusyActionId(`exam-${examId}`);
    try {
      const { url } = await getExamFileUrl(examId, download);
      const opened = window.open(url, "_blank", "noopener,noreferrer");
      if (!opened) window.location.assign(url);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível abrir o laudo.");
    } finally {
      setBusyActionId(null);
    }
  }

  const isLocked = editingId !== null && status === "finalizado";
  const filteredProtocols = (protocolsQuery.data ?? []).filter((p) =>
    p.title.toLowerCase().includes(protocolQuery.toLowerCase()),
  );

  return (
    <ClinicLayout active="visits" title="Prontuários">
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className={styles.container}
      >
        <PageHeader
          title="Prontuário e Atendimento"
          subtitle={
            canEditVisits
              ? "Registre a evolução clínica à esquerda com o histórico dos seus atendimentos à direita"
              : "Visualize e imprima o histórico completo de consultas, exames e documentos dos pacientes"
          }
          secondaryAction={
            canEditVisits ? (
              <Button
                variant="outline"
                className={styles.protocolTriggerBtn}
                onClick={() => setProtocolDialogOpen(true)}
                disabled={isLocked}
              >
                <BookOpenText className="h-4 w-4" />
                Aplicar Protocolo
              </Button>
            ) : undefined
          }
          action={
            canEditVisits ? (
              <Button onClick={resetNewVisit}>
                <Plus className="h-4 w-4" />
                Novo atendimento
              </Button>
            ) : undefined
          }
        />

        <div className={styles.workspaceGrid}>
          {/* Left Column: Editable Form (medico only) OR Read-Only Viewer (admin/recepcao) */}
          {canEditVisits ? (
            <section className={styles.card}>
              <div className={styles.cardHead}>
                <div>
                  <h2 className={styles.cardTitle}>
                    {editingId ? "Ficha de Atendimento" : "Novo Atendimento Clínico"}
                  </h2>
                  <p className={styles.cardSub}>
                    {queueEntryId
                      ? "Vinculado à fila de atendimento do dia."
                      : "Preencha os campos clínicos e salve como rascunho ou finalize."}
                  </p>
                </div>
                <StatusBadge value={VISIT_STATUS_LABEL[status] ?? status} />
              </div>

              {isLocked && (
                <div className={styles.lockedNotice}>
                  Este atendimento já foi finalizado. Para qualquer retificação auditada, acesse{" "}
                  <Link to="/reviews" className="font-semibold underline">
                    Revisões e Correções
                  </Link>
                  .
                </div>
              )}

              <form
                className={styles.form}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!patientId || !(ownDoctor?.id ?? doctorId)) {
                    toast.error("Selecione o paciente e o médico.");
                    return;
                  }
                  saveMutation.mutate("rascunho");
                }}
              >
                <div className={styles.rowThree}>
                  <div className={styles.field}>
                    <Label>Paciente</Label>
                    <Select value={patientId} onValueChange={setPatientId} disabled={isLocked}>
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
                    <Label>Médico</Label>
                    <Select
                      value={ownDoctor?.id ?? doctorId}
                      onValueChange={setDoctorId}
                      disabled={isLocked || Boolean(ownDoctor)}
                    >
                      <SelectTrigger>
                        <SelectValue placeholder="Selecione o médico" />
                      </SelectTrigger>
                      <SelectContent>
                        {doctors.map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {String(d["full_name"])}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>

                  <div className={styles.field}>
                    <Label htmlFor="visit-date">Data</Label>
                    <DateInput
                      id="visit-date"
                      value={visitDate}
                      disabled={isLocked}
                      onChange={setVisitDate}
                    />
                  </div>
                </div>

                <div className={styles.field}>
                  <Label htmlFor="chief-complaint">Queixa Principal</Label>
                  <Input
                    id="chief-complaint"
                    placeholder="Motivo principal do atendimento…"
                    value={chiefComplaint}
                    disabled={isLocked}
                    onChange={(e) => setChiefComplaint(e.target.value)}
                  />
                </div>

                <div className={styles.field}>
                  <Label htmlFor="anamnesis">Anamnese / História Clínica</Label>
                  <Textarea
                    id="anamnesis"
                    rows={4}
                    placeholder="Evolução dos sintomas, antecedentes, medicações em uso…"
                    value={anamnesis}
                    disabled={isLocked}
                    onChange={(e) => setAnamnesis(e.target.value)}
                  />
                </div>

                <div className={styles.field}>
                  <Label htmlFor="physical-exam">Exame Físico</Label>
                  <Textarea
                    id="physical-exam"
                    rows={3}
                    placeholder="Sinais vitais, inspeção e achados relevantes…"
                    value={physicalExam}
                    disabled={isLocked}
                    onChange={(e) => setPhysicalExam(e.target.value)}
                  />
                </div>

                <div className={styles.field}>
                  <Label htmlFor="diagnosis">Hipótese Diagnóstica / Diagnóstico</Label>
                  <Textarea
                    id="diagnosis"
                    rows={2}
                    placeholder="CID ou impressão diagnóstica…"
                    value={diagnosis}
                    disabled={isLocked}
                    onChange={(e) => setDiagnosis(e.target.value)}
                  />
                </div>

                <div className={styles.field}>
                  <Label htmlFor="conduct">Conduta / Plano Terapêutico</Label>
                  <Textarea
                    id="conduct"
                    rows={3}
                    placeholder="Prescrições, exames solicitados e orientações de retorno…"
                    value={conduct}
                    disabled={isLocked}
                    onChange={(e) => setConduct(e.target.value)}
                  />
                </div>

                <div className={styles.formActions}>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() =>
                      void navigate({
                        to: "/clinical-documents",
                        search: {
                          patientId,
                          doctorId: ownDoctor?.id ?? doctorId,
                          ...(editingId ? { visitId: editingId } : {}),
                        },
                      })
                    }
                  >
                    <FilePenLine className="h-4 w-4" />
                    Emitir Receituário / Doc
                  </Button>

                  {!isLocked && (
                    <div className={styles.btnGroup}>
                      <Button type="submit" variant="outline" disabled={saveMutation.isPending}>
                        {saveMutation.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Save className="h-4 w-4" />
                        )}
                        Salvar Rascunho
                      </Button>
                      <Button
                        type="button"
                        disabled={saveMutation.isPending}
                        onClick={() => saveMutation.mutate("finalizado")}
                      >
                        {saveMutation.isPending ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <CheckCircle2 className="h-4 w-4" />
                        )}
                        Finalizar Atendimento
                      </Button>
                    </div>
                  )}
                </div>
              </form>
            </section>
          ) : (
            <section className={styles.card}>
              <div className={styles.cardHead}>
                <div>
                  <h2 className={styles.cardTitle}>Consulta do Prontuário</h2>
                  <p className={styles.cardSub}>
                    Selecione um paciente para visualizar e imprimir seu histórico clínico completo.
                  </p>
                </div>
                {viewingVisit && (
                  <StatusBadge value={VISIT_STATUS_LABEL[viewingVisit.status] ?? viewingVisit.status} />
                )}
              </div>

              <div className={styles.form}>
                <div className={styles.readOnlyNotice}>
                  <Eye className="h-4 w-4 shrink-0 text-primary" />
                  <span>
                    Modo somente visualização e impressão — apenas o médico responsável pode criar
                    ou editar prontuários.
                  </span>
                </div>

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

                {!viewingVisit ? (
                  <EmptyState
                    icon={ClipboardList}
                    title="Nenhuma consulta selecionada"
                    description="Escolha uma consulta no Histórico do Paciente ao lado para visualizar os detalhes ou imprimir em PDF."
                  />
                ) : (
                  <>
                    <div className={styles.readOnlyMetaGrid}>
                      <div className={styles.readOnlyField}>
                        <span className={styles.readOnlyLabel}>Data</span>
                        <strong className={styles.readOnlyValue}>
                          {formatDateBr(viewingVisit.visit_date)}
                        </strong>
                      </div>
                      <div className={styles.readOnlyField}>
                        <span className={styles.readOnlyLabel}>Médico responsável</span>
                        <strong className={styles.readOnlyValue}>
                          {viewingVisit.doctor_name ?? "—"}
                        </strong>
                      </div>
                      <div className={styles.readOnlyField}>
                        <span className={styles.readOnlyLabel}>CRM</span>
                        <strong className={styles.readOnlyValue}>
                          {formatDoctorCrm(viewingVisit.doctor_crm) || "—"}
                        </strong>
                      </div>
                    </div>

                    <div className={styles.readOnlyField}>
                      <span className={styles.readOnlyLabel}>Queixa Principal</span>
                      <p className={styles.readOnlyValue}>
                        {viewingVisit.chief_complaint || "Não informada."}
                      </p>
                    </div>

                    <div className={styles.readOnlyField}>
                      <span className={styles.readOnlyLabel}>Anamnese / História Clínica</span>
                      <p className={styles.readOnlyValue}>
                        {viewingVisit.anamnesis || "Não informada."}
                      </p>
                    </div>

                    <div className={styles.readOnlyField}>
                      <span className={styles.readOnlyLabel}>Exame Físico</span>
                      <p className={styles.readOnlyValue}>
                        {viewingVisit.physical_exam || "Não informado."}
                      </p>
                    </div>

                    <div className={styles.readOnlyField}>
                      <span className={styles.readOnlyLabel}>Hipótese Diagnóstica / Diagnóstico</span>
                      <p className={styles.readOnlyValue}>
                        {viewingVisit.diagnosis || "Não informado."}
                      </p>
                    </div>

                    <div className={styles.readOnlyField}>
                      <span className={styles.readOnlyLabel}>Conduta / Plano Terapêutico</span>
                      <p className={styles.readOnlyValue}>
                        {viewingVisit.conduct || "Não informada."}
                      </p>
                    </div>

                    <div className={styles.formActions}>
                      <span className={styles.cardSub}>Documento somente leitura</span>
                      <Button
                        type="button"
                        disabled={busyActionId === `visit-${viewingVisit.id}`}
                        onClick={() => {
                          void handlePrintVisit(viewingVisit);
                        }}
                      >
                        {busyActionId === `visit-${viewingVisit.id}` ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <Printer className="h-4 w-4" />
                        )}
                        Imprimir Prontuário (PDF)
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </section>
          )}

          {/* Right Column: Patient Clinical History */}
          <aside className={styles.historyCard}>
            <div className={styles.cardHead}>
              <div>
                <h2 className={styles.cardTitle}>Histórico do Paciente</h2>
                <p className={styles.cardSub}>
                  {history?.patient.full_name ?? "Selecione um paciente"}
                  {isDoctorRole ? " · Apenas seus registros" : " · Histórico completo"}
                </p>
              </div>
            </div>

            {!patientId ? (
              <EmptyState
                icon={ClipboardList}
                title="Selecione um paciente"
                description="O histórico de consultas, documentos e exames aparecerá aqui."
              />
            ) : historyQuery.isPending ? (
              <LoadingSkeleton variant="cards" />
            ) : (
              <Tabs defaultValue="visits">
                <TabsList>
                  <TabsTrigger value="visits">
                    Consultas ({history?.visits.length ?? 0})
                  </TabsTrigger>
                  <TabsTrigger value="exams">Exames ({history?.exams.length ?? 0})</TabsTrigger>
                  <TabsTrigger value="docs">
                    Docs ({history?.documents.length ?? 0})
                  </TabsTrigger>
                </TabsList>

                <TabsContent value="visits">
                  <div className={styles.historyList}>
                    {(history?.visits ?? []).length === 0 ? (
                      <p className={styles.cardSub}>
                        {isDoctorRole
                          ? "Nenhuma consulta sua registrada para este paciente."
                          : "Nenhuma consulta registrada para este paciente."}
                      </p>
                    ) : (
                      history?.visits.map((v) => (
                        <article key={v.id} className={styles.historyItem}>
                          <div className={styles.historyTop}>
                            <strong className={styles.historyTitle}>
                              {formatDateBr(v.visit_date)}
                            </strong>
                            <StatusBadge value={VISIT_STATUS_LABEL[v.status] ?? v.status} />
                          </div>
                          <p className={styles.historyMeta}>{v.doctor_name ?? "Médico"}</p>
                          <p className={styles.historyBody}>
                            {v.diagnosis || v.chief_complaint || "Sem diagnóstico informado."}
                          </p>
                          <div className={styles.historyActions}>
                            {canEditVisits ? (
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => loadVisitIntoForm(v)}
                              >
                                Abrir no editor
                              </Button>
                            ) : (
                              <Button
                                size="xs"
                                variant="outline"
                                onClick={() => setViewingVisit(v)}
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Visualizar
                              </Button>
                            )}
                            <Button
                              size="xs"
                              variant="outline"
                              disabled={busyActionId === `visit-${v.id}`}
                              onClick={() => {
                                void handlePrintVisit(v);
                              }}
                            >
                              {busyActionId === `visit-${v.id}` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Printer className="h-3.5 w-3.5" />
                              )}
                              Imprimir
                            </Button>
                          </div>
                        </article>
                      ))
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="exams">
                  <div className={styles.historyList}>
                    {(history?.exams ?? []).length === 0 ? (
                      <p className={styles.cardSub}>
                        {isDoctorRole
                          ? "Nenhum exame seu vinculado a este paciente."
                          : "Nenhum exame vinculado a este paciente."}
                      </p>
                    ) : (
                      history?.exams.map((ex) => (
                        <article key={ex.id} className={styles.historyItem}>
                          <div className={styles.historyTop}>
                            <strong className={styles.historyTitle}>{ex.title}</strong>
                            <StatusBadge value={ex.status} />
                          </div>
                          <p className={styles.historyMeta}>
                            {ex.category} · {formatDateBr(ex.exam_date)}
                            {ex.doctor_name ? ` · ${ex.doctor_name}` : ""}
                          </p>
                          {ex.has_file && (
                            <div className={styles.historyActions}>
                              <Button
                                size="xs"
                                variant="outline"
                                disabled={busyActionId === `exam-${ex.id}`}
                                onClick={() => {
                                  void handleOpenExam(ex.id, false);
                                }}
                              >
                                <Eye className="h-3.5 w-3.5" />
                                Visualizar
                              </Button>
                              <Button
                                size="xs"
                                variant="outline"
                                disabled={busyActionId === `exam-${ex.id}`}
                                onClick={() => {
                                  void handleOpenExam(ex.id, true);
                                }}
                              >
                                <Download className="h-3.5 w-3.5" />
                                Baixar
                              </Button>
                            </div>
                          )}
                        </article>
                      ))
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="docs">
                  <div className={styles.historyList}>
                    {(history?.documents ?? []).length === 0 ? (
                      <p className={styles.cardSub}>
                        {isDoctorRole
                          ? "Nenhum documento clínico seu emitido para este paciente."
                          : "Nenhum documento clínico emitido."}
                      </p>
                    ) : (
                      history?.documents.map((doc) => (
                        <article key={doc.id} className={styles.historyItem}>
                          <div className={styles.historyTop}>
                            <strong className={styles.historyTitle}>{doc.title}</strong>
                            <StatusBadge
                              value={DOC_TYPE_LABELS[doc.type] ?? doc.type}
                              tone="info"
                            />
                          </div>
                          <p className={styles.historyMeta}>
                            {doc.doctor_name ?? "Médico"} · {formatDateBr(doc.issued_at)}
                          </p>
                          <div className={styles.historyActions}>
                            <Button
                              size="xs"
                              variant="outline"
                              disabled={busyActionId === `doc-${doc.id}`}
                              onClick={() => {
                                void handlePrintDocument(doc.id);
                              }}
                            >
                              {busyActionId === `doc-${doc.id}` ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Printer className="h-3.5 w-3.5" />
                              )}
                              Imprimir PDF
                            </Button>
                          </div>
                        </article>
                      ))
                    )}
                  </div>
                </TabsContent>
              </Tabs>
            )}
          </aside>
        </div>

        {/* Protocol Picker Modal (medico only) */}
        {canEditVisits && (
          <Dialog open={protocolDialogOpen} onOpenChange={setProtocolDialogOpen}>
            <DialogContent>
              <DialogTitle>Aplicar Protocolo Clínico</DialogTitle>
              <DialogDescription>
                Selecione um modelo padronizado para inserir automaticamente na evolução.
              </DialogDescription>

              <Input
                placeholder="Buscar protocolo por título…"
                value={protocolQuery}
                onChange={(e) => setProtocolQuery(e.target.value)}
              />

              <div className={styles.protocolList}>
                {filteredProtocols.length === 0 ? (
                  <p className={styles.cardSub}>Nenhum protocolo ativo encontrado.</p>
                ) : (
                  filteredProtocols.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={styles.protocolBtn}
                      onClick={() => applyProtocol(p)}
                    >
                      <strong className={styles.protocolTitle}>{p.title}</strong>
                      <span className={styles.protocolMeta}>
                        {p.category} {p.specialty ? `· ${p.specialty}` : ""}
                      </span>
                      <p className={styles.protocolPreview}>{p.content_template}</p>
                    </button>
                  ))
                )}
              </div>
            </DialogContent>
          </Dialog>
        )}
      </motion.div>
    </ClinicLayout>
  );
}
