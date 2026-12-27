import { useEffect, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { z } from "zod";
import {
  BookOpenText,
  CheckCircle2,
  ClipboardList,
  FilePenLine,
  Loader2,
  Plus,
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
import { clinicHead } from "@/lib/clinic-head";
import { today } from "@/lib/clinic";
import { enforceModuleAccess, requireAuth, useClinic, useLookupTable } from "@/lib/clinic-query";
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

function VisitsPage() {
  const clinic = useClinic();
  const search = Route.useSearch();
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const patients = useLookupTable("patients", clinic.role !== "paciente");
  const doctors = useLookupTable("doctors", clinic.role !== "paciente");

  const [editingId, setEditingId] = useState<string | null>(search.visitId ?? null);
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

  useEffect(() => {
    if (search.patientId) setPatientId(search.patientId);
    if (search.doctorId) setDoctorId(search.doctorId);
    if (search.queueEntryId) setQueueEntryId(search.queueEntryId);
  }, [search.doctorId, search.patientId, search.queueEntryId]);

  useEffect(() => {
    if (!patientId && patients[0]?.id) setPatientId(patients[0].id);
  }, [patientId, patients]);

  useEffect(() => {
    if (!doctorId && doctors[0]?.id) setDoctorId(doctors[0].id);
  }, [doctorId, doctors]);

  const historyQuery = useQuery({
    queryKey: ["patient-clinical-history", patientId],
    enabled: Boolean(patientId),
    queryFn: () => visitsService.getPatientHistory(patientId),
  });

  const protocolsQuery = useQuery({
    queryKey: ["clinical-protocols", "active"],
    enabled: protocolDialogOpen,
    queryFn: () => protocolsService.list({ active: true }),
  });

  const saveMutation = useMutation({
    mutationFn: (targetStatus: "rascunho" | "finalizado") => {
      const pat = patients.find((p) => p.id === patientId);
      const doc = doctors.find((d) => d.id === doctorId);
      const payload = {
        patient_id: patientId,
        doctor_id: doctorId,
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
    setDoctorId(visit.doctor_id);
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
      prev ? `${prev}\n\n[${protocol.title}]\n${protocol.content_template}` : protocol.content_template,
    );
    if (!conduct.trim()) {
      setConduct(`Protocolo aplicado: ${protocol.title}`);
    }
    setProtocolDialogOpen(false);
    toast.success(`Protocolo "${protocol.title}" aplicado ao atendimento.`);
  }

  const isLocked = editingId !== null && status === "finalizado";
  const history = historyQuery.data;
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
          subtitle="Registre a evolução clínica à esquerda com o histórico consolidado do paciente à direita"
          secondaryAction={
            <Button
              variant="outline"
              className={styles.protocolTriggerBtn}
              onClick={() => setProtocolDialogOpen(true)}
              disabled={isLocked}
            >
              <BookOpenText className="h-4 w-4" />
              Aplicar Protocolo
            </Button>
          }
          action={
            <Button onClick={resetNewVisit}>
              <Plus className="h-4 w-4" />
              Novo atendimento
            </Button>
          }
        />

        <div className={styles.workspaceGrid}>
          {/* Left Column: Objective Clinical Encounter Form */}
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
                if (!patientId || !doctorId) {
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
                  <Select value={doctorId} onValueChange={setDoctorId} disabled={isLocked}>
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
                  <Input
                    id="visit-date"
                    type="date"
                    value={visitDate}
                    disabled={isLocked}
                    onChange={(e) => setVisitDate(e.target.value)}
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
                        doctorId,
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

          {/* Right Column: Summarized Patient Clinical History */}
          <aside className={styles.historyCard}>
            <div className={styles.cardHead}>
              <div>
                <h2 className={styles.cardTitle}>Histórico do Paciente</h2>
                <p className={styles.cardSub}>
                  {history?.patient.full_name ?? "Selecione um paciente"}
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
                      <p className={styles.cardSub}>Nenhuma consulta registrada para este paciente.</p>
                    ) : (
                      history?.visits.map((v) => (
                        <article key={v.id} className={styles.historyItem}>
                          <div className={styles.historyTop}>
                            <strong className={styles.historyTitle}>{v.visit_date}</strong>
                            <StatusBadge value={VISIT_STATUS_LABEL[v.status] ?? v.status} />
                          </div>
                          <p className={styles.historyMeta}>{v.doctor_name ?? "Médico"}</p>
                          <p className={styles.historyBody}>
                            {v.diagnosis || v.chief_complaint || "Sem diagnóstico informado."}
                          </p>
                          <div className="mt-2">
                            <Button
                              size="xs"
                              variant="outline"
                              onClick={() => loadVisitIntoForm(v)}
                            >
                              Abrir no editor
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
                      <p className={styles.cardSub}>Nenhum exame vinculado a este paciente.</p>
                    ) : (
                      history?.exams.map((ex) => (
                        <article key={ex.id} className={styles.historyItem}>
                          <div className={styles.historyTop}>
                            <strong className={styles.historyTitle}>{ex.title}</strong>
                            <StatusBadge value={ex.status} />
                          </div>
                          <p className={styles.historyMeta}>
                            {ex.category} · {ex.exam_date}
                          </p>
                        </article>
                      ))
                    )}
                  </div>
                </TabsContent>

                <TabsContent value="docs">
                  <div className={styles.historyList}>
                    {(history?.documents ?? []).length === 0 ? (
                      <p className={styles.cardSub}>Nenhum documento clínico emitido.</p>
                    ) : (
                      history?.documents.map((doc) => (
                        <article key={doc.id} className={styles.historyItem}>
                          <div className={styles.historyTop}>
                            <strong className={styles.historyTitle}>{doc.title}</strong>
                            <StatusBadge value={doc.type} tone="info" />
                          </div>
                          <p className={styles.historyMeta}>
                            {doc.doctor_name ?? "Médico"} ·{" "}
                            {doc.issued_at
                              ? new Date(doc.issued_at).toLocaleDateString("pt-BR")
                              : "—"}
                          </p>
                        </article>
                      ))
                    )}
                  </div>
                </TabsContent>
              </Tabs>
            )}
          </aside>
        </div>

        {/* Protocol Picker Modal */}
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
      </motion.div>
    </ClinicLayout>
  );
}
