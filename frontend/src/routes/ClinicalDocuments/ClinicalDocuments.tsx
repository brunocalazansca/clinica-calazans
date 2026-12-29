import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { z } from "zod";
import {
  ClipboardCheck,
  Download,
  Eye,
  FilePenLine,
  FileText,
  Loader2,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { ClinicLayout } from "@/components/ClinicLayout/ClinicLayout";
import { ConfirmDialog } from "@/components/ConfirmDialog/ConfirmDialog";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/Dialog/Dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/Select/Select";
import { clinicHead } from "@/lib/clinic-head";
import { clinicalDocumentPdf } from "@/lib/clinic-pdf";
import {
  enforceModuleAccess,
  requireAuth,
  STATIC_CATALOG_STALE_TIME,
  useClinic,
  useLookupTable,
} from "@/lib/clinic-query";
import { hasCapability } from "@/lib/permissions";
import {
  clinicalDocumentsService,
  type ClinicalDocumentItem,
  type ClinicalDocumentType,
} from "@/services/clinicalDocumentsService";
import { protocolsService } from "@/services/protocolsService";
import { reviewsService } from "@/services/reviewsService";
import styles from "./ClinicalDocuments.module.scss";

export const Route = createFileRoute("/clinical-documents")({
  validateSearch: z.object({
    patientId: z.string().optional(),
    doctorId: z.string().optional(),
    visitId: z.string().optional(),
  }),
  beforeLoad: requireAuth,
  loader: ({ context }) => enforceModuleAccess(context.queryClient, "clinical-documents"),
  head: () =>
    clinicHead(
      "Receituário e Documentos",
      "Emita receitas, atestados e laudos com pré-visualização e PDF assinado.",
    ),
  pendingComponent: () => <LoadingSkeleton variant="page" />,
  component: ClinicalDocumentsPage,
});

const DOC_TYPE_LABELS: Record<ClinicalDocumentType, string> = {
  receituario: "Receituário",
  atestado: "Atestado",
  laudo: "Laudo Clínico",
  encaminhamento: "Encaminhamento",
  solicitacao_exame: "Solicitação de Exame",
};

interface MedicationItem {
  id: string;
  name: string;
  dosage: string;
  period: string;
}

function composeDocumentContent(medications: MedicationItem[], description: string): string {
  const medBlocks = medications
    .map((m) => ({
      header: [m.name.trim(), m.dosage.trim()].filter(Boolean).join(" — "),
      period: m.period.trim(),
    }))
    .filter((m) => m.header !== "" || m.period !== "")
    .map((m, idx) => {
      if (m.header && m.period) {
        return `${idx + 1}. ${m.header}\n   ${m.period}`;
      }
      return `${idx + 1}. ${m.header || m.period}`;
    });

  const desc = description.trim();
  if (medBlocks.length === 0) return description;
  if (!desc) return medBlocks.join("\n\n");
  return `${medBlocks.join("\n\n")}\n\n${description}`;
}

function ClinicalDocumentsPage() {
  const clinic = useClinic();
  const search = Route.useSearch();
  const queryClient = useQueryClient();

  const canCreateDocument = hasCapability(clinic.role, "canCreateClinicalDocument");
  const canRequestReview = canCreateDocument && hasCapability(clinic.role, "canRequestReview");

  const patients = useLookupTable("patients", canCreateDocument);
  const doctors = useLookupTable("doctors", canCreateDocument);

  const ownDoctor = useMemo(
    () =>
      canCreateDocument
        ? doctors.find((d) => String(d["user_id"] ?? "") === clinic.userId) ?? null
        : null,
    [canCreateDocument, doctors, clinic.userId],
  );

  const [patientId, setPatientId] = useState(search.patientId ?? "");
  const [doctorId, setDoctorId] = useState(search.doctorId ?? "");
  const [visitId] = useState<string | null>(search.visitId ?? null);
  const [docType, setDocType] = useState<ClinicalDocumentType | "">("");
  const [protocolId, setProtocolId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [medications, setMedications] = useState<MedicationItem[]>([]);
  const [content, setContent] = useState("");
  const [listSearch, setListSearch] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [deletingDoc, setDeletingDoc] = useState<ClinicalDocumentItem | null>(null);
  const [viewingDoc, setViewingDoc] = useState<ClinicalDocumentItem | null>(null);

  const composedContent = composeDocumentContent(
    docType === "receituario" ? medications : [],
    content,
  );
  const resolvedTitle = title.trim() || (docType ? DOC_TYPE_LABELS[docType] : "");

  function addMedication() {
    setMedications((prev) => [
      ...prev,
      { id: crypto.randomUUID(), name: "", dosage: "", period: "" },
    ]);
  }

  function updateMedication(id: string, field: keyof Omit<MedicationItem, "id">, value: string) {
    setMedications((prev) => prev.map((m) => (m.id === id ? { ...m, [field]: value } : m)));
  }

  function removeMedication(id: string) {
    setMedications((prev) => prev.filter((m) => m.id !== id));
  }

  useEffect(() => {
    if (search.patientId) setPatientId(search.patientId);
    if (search.doctorId && !ownDoctor) setDoctorId(search.doctorId);
  }, [search.doctorId, search.patientId, ownDoctor]);

  useEffect(() => {
    if (ownDoctor) setDoctorId(ownDoctor.id);
  }, [ownDoctor]);

  const docsQuery = useQuery({
    queryKey: ["clinical-documents", clinic.role, clinic.userId],
    queryFn: () => clinicalDocumentsService.list(),
  });

  const protocolsQuery = useQuery({
    queryKey: ["clinical-protocols", "active"],
    enabled: canCreateDocument,
    staleTime: STATIC_CATALOG_STALE_TIME,
    queryFn: () => protocolsService.list({ active: true }),
  });

  const effectiveDoctorId = ownDoctor?.id ?? doctorId;
  const selectedPatient = patients.find((p) => p.id === patientId);
  const selectedDoctor = doctors.find((d) => d.id === effectiveDoctorId);

  const issueMutation = useMutation({
    mutationFn: () =>
      clinicalDocumentsService.create({
        visit_id: visitId,
        patient_id: patientId,
        doctor_id: effectiveDoctorId,
        protocol_id: protocolId && protocolId !== "none" ? protocolId : null,
        type: (docType || "receituario") as ClinicalDocumentType,
        title: resolvedTitle || "Receituário",
        content: composedContent.trim(),
        patient_name: String(selectedPatient?.["full_name"] ?? "Paciente"),
        doctor_name: String(selectedDoctor?.["full_name"] ?? "Médico"),
        doctor_crm: String(selectedDoctor?.["crm"] ?? ""),
        doctor_specialty: String(selectedDoctor?.["specialty"] ?? ""),
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["clinical-documents"] });
      void queryClient.invalidateQueries({ queryKey: ["patient-clinical-history", patientId] });
      toast.success("Documento clínico emitido e salvo no prontuário.");
    },
    onError: (err) => toast.error(err.message),
  });

  const requestReviewMutation = useMutation({
    mutationFn: (doc: ClinicalDocumentItem) =>
      reviewsService.createReview({
        reviewable_type: "document",
        reviewable_id: doc.id,
        label: doc.title,
        comments: "Revisão solicitada a partir do emissor de documentos.",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["clinical-reviews"] });
      toast.success("Documento enviado para a fila de revisões.");
    },
    onError: (err) => toast.error(err.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (doc: ClinicalDocumentItem) => clinicalDocumentsService.remove(doc.id),
    onSuccess: (_data, doc) => {
      void queryClient.invalidateQueries({ queryKey: ["clinical-documents"] });
      void queryClient.invalidateQueries({ queryKey: ["patient-clinical-history", doc.patient_id] });
      toast.success("Documento clínico excluído com sucesso.");
      setDeletingDoc(null);
    },
    onError: (err) => {
      toast.error(err.message);
      setDeletingDoc(null);
    },
  });

  if (clinic.role === "paciente") {
    return (
      <ClinicLayout active="clinical-documents" title="Receituário e Docs">
        <section className={styles.restrictedCard}>
          <EmptyState
            icon={ShieldAlert}
            title="Acesso restrito"
            description="A emissão de documentos clínicos é restrita ao corpo clínico e equipe."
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

  function handleSelectProtocol(nextId: string) {
    setProtocolId(nextId);
    if (nextId === "none") return;
    const protocol = (protocolsQuery.data ?? []).find((p) => p.id === nextId);
    if (!protocol) return;
    setTitle(protocol.title);
    setContent(protocol.content_template);
    if (protocol.category === "receituario") setDocType("receituario");
    if (protocol.category === "atestado") {
      setDocType("atestado");
      setMedications([]);
    }
    toast.info(`Modelo "${protocol.title}" carregado no editor.`);
  }

  async function handleGeneratePreviewPdf() {
    if (!docType || !composedContent.trim()) {
      toast.error(
        "Selecione o tipo de documento e preencha o conteúdo (ou adicione um medicamento) antes de gerar o PDF.",
      );
      return;
    }
    setPdfBusy(true);
    try {
      await clinicalDocumentPdf({
        title: resolvedTitle || DOC_TYPE_LABELS[docType],
        typeLabel: DOC_TYPE_LABELS[docType],
        content: composedContent.trim(),
        patientName: String(selectedPatient?.["full_name"] ?? "Paciente"),
        patientCpf: selectedPatient?.["cpf"] ? String(selectedPatient["cpf"]) : null,
        doctorName: String(selectedDoctor?.["full_name"] ?? "Médico Responsável"),
        doctorCrm: selectedDoctor?.["crm"] ? String(selectedDoctor["crm"]) : null,
        doctorSpecialty: selectedDoctor?.["specialty"] ? String(selectedDoctor["specialty"]) : null,
        ...(docType === "solicitacao_exame"
          ? {
              portalAccess: {
                username: selectedPatient?.["username"]
                  ? String(selectedPatient["username"])
                  : null,
              },
            }
          : {}),
      });
      toast.success("PDF gerado com cabeçalho da clínica e assinatura médica.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível gerar o PDF.");
    } finally {
      setPdfBusy(false);
    }
  }

  async function handleDownloadIssuedPdf(doc: ClinicalDocumentItem) {
    try {
      const payload = await clinicalDocumentsService.getPdfPayload(doc.id);
      await clinicalDocumentPdf({
        title: payload.document.title,
        typeLabel: DOC_TYPE_LABELS[payload.document.type] ?? payload.document.type,
        content: payload.document.content,
        issuedAt: payload.document.issued_at,
        patientName: payload.patient.full_name ?? "Paciente",
        patientCpf: payload.patient.cpf ?? null,
        doctorName: payload.doctor.full_name ?? "Médico",
        doctorCrm: payload.doctor.crm ?? null,
        doctorSpecialty: payload.doctor.specialty ?? null,
        ...(payload.document.type === "solicitacao_exame"
          ? {
              portalAccess: {
                username: payload.patient.username ?? null,
              },
            }
          : {}),
      });
      toast.success("PDF do documento emitido baixado.");
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao baixar PDF.");
    }
  }

  const filteredDocs = (docsQuery.data ?? []).filter((d) => {
    if (clinic.demo && canCreateDocument && ownDoctor && d.doctor_id !== ownDoctor.id) {
      return false;
    }
    if (!listSearch) return true;
    const term = listSearch.toLowerCase();
    return (
      String(d.patient_name ?? "")
        .toLowerCase()
        .includes(term) ||
      d.title.toLowerCase().includes(term)
    );
  });

  const columns: DataColumn<ClinicalDocumentItem>[] = [
    {
      key: "patient",
      label: "Paciente",
      render: (r) => <Person name={r.patient_name ?? "Paciente"} />,
    },
    {
      key: "title",
      label: "Título",
      render: (r) => r.title,
    },
    {
      key: "type",
      label: "Tipo",
      render: (r) => <StatusBadge value={DOC_TYPE_LABELS[r.type] ?? r.type} tone="info" />,
    },
    {
      key: "doctor",
      label: "Médico",
      render: (r) => `${r.doctor_name ?? "—"}${r.doctor_crm ? ` (${r.doctor_crm})` : ""}`,
    },
    {
      key: "issued_at",
      label: "Emissão",
      render: (r) => (r.issued_at ? new Date(r.issued_at).toLocaleDateString("pt-BR") : "—"),
    },
    {
      key: "document_actions",
      label: "Documento",
      render: (r) => (
        <div className={styles.docActions}>
          <button
            type="button"
            className={styles.docIconBtn}
            title="Visualizar documento"
            aria-label="Visualizar documento"
            data-tooltip="Visualizar documento"
            onClick={() => setViewingDoc(r)}
          >
            <Eye className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={styles.docIconBtn}
            title="Baixar PDF"
            aria-label="Baixar PDF"
            data-tooltip="Baixar PDF"
            onClick={() => {
              void handleDownloadIssuedPdf(r);
            }}
          >
            <Download className="h-4 w-4" />
          </button>
        </div>
      ),
    },
  ];

  return (
    <ClinicLayout active="clinical-documents" title="Receituário e Docs">
      <motion.div
        initial={{ opacity: 0, y: 6 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.18 }}
        className={styles.container}
      >
        <PageHeader
          title="Receituário e Documentos Clínicos"
          subtitle={
            canCreateDocument
              ? "Redija receitas, atestados e laudos a partir de protocolos e gere o PDF com assinatura médica."
              : "Pesquise pelo nome do paciente para visualizar e imprimir receitas, atestados e laudos emitidos."
          }
        />

        {canCreateDocument && (
        <div className={styles.editorGrid}>
          {/* Left: Clean Document Editor */}
          <section className={styles.card}>
            <form
              className={styles.form}
              onSubmit={(e) => {
                e.preventDefault();
                if (!patientId || !effectiveDoctorId || !docType || !composedContent.trim()) {
                  toast.error("Preencha paciente, médico, tipo e prescrição ou medicamentos.");
                  return;
                }
                issueMutation.mutate();
              }}
            >
              <div className={styles.twoCols}>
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
                  <Label>Médico Emissor</Label>
                  <Select
                    value={effectiveDoctorId}
                    onValueChange={setDoctorId}
                    disabled={Boolean(ownDoctor)}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o médico" />
                    </SelectTrigger>
                    <SelectContent>
                      {doctors.map((d) => (
                        <SelectItem key={d.id} value={d.id}>
                          {String(d["full_name"])} · {String(d["crm"])}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className={styles.twoCols}>
                <div className={styles.field}>
                  <Label>Tipo de documento</Label>
                  <Select
                    value={docType}
                    onValueChange={(v) => {
                      const nextType = v as ClinicalDocumentType;
                      setDocType(nextType);
                      if (nextType !== "receituario") setMedications([]);
                      if (!protocolId || protocolId === "none") setTitle("");
                    }}
                  >
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione o tipo" />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(DOC_TYPE_LABELS).map(([k, label]) => (
                        <SelectItem key={k} value={k}>
                          {label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className={styles.field}>
                  <Label>Protocolo clínico (opcional)</Label>
                  <Select value={protocolId} onValueChange={handleSelectProtocol}>
                    <SelectTrigger>
                      <SelectValue placeholder="Selecione um protocolo" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="none">Documento livre</SelectItem>
                      {(protocolsQuery.data ?? []).map((p) => (
                        <SelectItem key={p.id} value={p.id}>
                          {p.title}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              </div>

              {docType === "receituario" && (
                <div className={styles.medicationsSection}>
                  <div className={styles.medicationsBar}>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={addMedication}
                    >
                      <Plus className="h-4 w-4" />
                      Adicionar medicamento
                    </Button>
                  </div>

                  {medications.length > 0 && (
                    <div className={styles.medicationsList}>
                      {medications.map((med, idx) => (
                        <div key={med.id} className={styles.medicationRow}>
                          <div className={styles.field}>
                            <Label htmlFor={`med-name-${med.id}`}>Nome</Label>
                            <Input
                              id={`med-name-${med.id}`}
                              placeholder="Ex.: Dipirona 500mg"
                              value={med.name}
                              onChange={(e) => updateMedication(med.id, "name", e.target.value)}
                            />
                          </div>
                          <div className={styles.field}>
                            <Label htmlFor={`med-dosage-${med.id}`}>Dosagem</Label>
                            <Input
                              id={`med-dosage-${med.id}`}
                              placeholder="Ex.: 1 comp. 6/6h"
                              value={med.dosage}
                              onChange={(e) => updateMedication(med.id, "dosage", e.target.value)}
                            />
                          </div>
                          <Button
                            type="button"
                            size="icon"
                            variant="ghost"
                            aria-label={`Remover medicamento ${idx + 1}`}
                            className={styles.removeMedBtn}
                            onClick={() => removeMedication(med.id)}
                          >
                            <Trash2 className="h-4 w-4" />
                          </Button>
                          <div className={styles.medicationPeriodField}>
                            <Label htmlFor={`med-period-${med.id}`}>Período</Label>
                            <Input
                              id={`med-period-${med.id}`}
                              placeholder="Ex.: Por 5 dias"
                              value={med.period}
                              onChange={(e) => updateMedication(med.id, "period", e.target.value)}
                            />
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              <div className={styles.field}>
                <Label htmlFor="doc-content">Conteúdo / Prescrição</Label>
                <Textarea
                  id="doc-content"
                  rows={10}
                  placeholder="Digite o texto completo do receituário, atestado ou laudo…"
                  value={content}
                  onChange={(e) => setContent(e.target.value)}
                />
              </div>

              <div className={styles.actions}>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pdfBusy}
                  onClick={() => {
                    void handleGeneratePreviewPdf();
                  }}
                >
                  {pdfBusy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Download className="h-4 w-4" />
                  )}
                  Gerar PDF
                </Button>
                <Button type="submit" disabled={issueMutation.isPending}>
                  {issueMutation.isPending ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <FilePenLine className="h-4 w-4" />
                  )}
                  Salvar e Emitir
                </Button>
              </div>
            </form>
          </section>

          {/* Right: Live Printable Preview */}
          <aside className={styles.previewPaper}>
            <div className={styles.previewBanner}>
              <img
                src="/calazans-logo.png"
                alt="Calazans Medicina e Diagnóstico"
                className={styles.previewLogo}
              />
              <div>
                <p className={styles.previewClinicName}>Calazans Medicina e Diagnóstico</p>
                <p className={styles.previewClinicSub}>
                  Ultrassonografia · Exames Laboratoriais · Consultas Especializadas · (61)
                  3637-3733
                </p>
              </div>
            </div>
            <div className={styles.previewBody}>
              <div>
                {docType && resolvedTitle && resolvedTitle !== DOC_TYPE_LABELS[docType] && (
                  <span className={styles.previewType}>{DOC_TYPE_LABELS[docType]}</span>
                )}
                <h3 className={styles.previewTitle}>
                  {resolvedTitle || "Documento Clínico"}
                </h3>
              </div>

              <div className={styles.previewPatientBox}>
                <span>
                  <strong>Paciente:</strong> {String(selectedPatient?.["full_name"] ?? "—")}
                </span>
                <span>
                  <strong>Data:</strong> {new Date().toLocaleDateString("pt-BR")}
                </span>
              </div>

              <div className={styles.previewContent}>
                {composedContent.trim()
                  ? composedContent
                  : "O texto do documento aparecerá formatado aqui em tempo real."}
              </div>

              <div className={styles.previewSignature}>
                <span className={styles.signatureLine} />
                <strong className={styles.signatureDoctor}>
                  {String(selectedDoctor?.["full_name"] ?? "Médico Responsável")}
                </strong>
                <span className={styles.signatureCrm}>
                  {selectedDoctor?.["crm"]
                    ? /^crm\s*[-:]/i.test(String(selectedDoctor["crm"]).trim())
                      ? String(selectedDoctor["crm"]).trim().replace(/^crm\s*:\s*/i, "CRM - ")
                      : `CRM - ${String(selectedDoctor["crm"]).trim()}`
                    : "CRM - —"}
                </span>
              </div>
            </div>
          </aside>
        </div>
        )}

        {/* Issued Documents Listing */}
        <section className={styles.tablePanel}>
          <div className={styles.toolbar}>
            <div className={styles.searchWrap}>
              <Search className={styles.searchIcon} />
              <Input
                placeholder={
                  canCreateDocument
                    ? "Buscar documentos emitidos por paciente ou título…"
                    : "Buscar paciente pelo nome…"
                }
                className={styles.searchInput}
                value={listSearch}
                onChange={(e) => setListSearch(e.target.value)}
              />
            </div>
          </div>

          <DataTable
            rows={filteredDocs}
            columns={columns}
            loading={docsQuery.isPending}
            {...(canCreateDocument
              ? {
                  menuActions: (doc: ClinicalDocumentItem) => {
                    const actions: RowMenuAction<ClinicalDocumentItem>[] = [
                      {
                        label: "Carregar no editor",
                        icon: FilePenLine,
                        onClick: () => {
                          setPatientId(doc.patient_id);
                          setDoctorId(ownDoctor?.id ?? doc.doctor_id);
                          setDocType(doc.type);
                          setTitle(doc.title);
                          setMedications([]);
                          setContent(doc.content);
                          toast.info("Documento carregado para visualização no editor.");
                        },
                      },
                    ];
                    if (canRequestReview) {
                      actions.push({
                        label: "Solicitar revisão",
                        icon: ClipboardCheck,
                        onClick: () => requestReviewMutation.mutate(doc),
                      });
                    }
                    actions.push({
                      label: "Excluir documento",
                      icon: Trash2,
                      destructive: true,
                      separatorBefore: true,
                      onClick: () => setDeletingDoc(doc),
                    });
                    return actions;
                  },
                }
              : {})}
            empty={
              <EmptyState
                icon={FileText}
                title="Nenhum documento encontrado"
                description={
                  canCreateDocument
                    ? "Utilize o editor acima para gerar o primeiro receituário, atestado ou laudo."
                    : "Nenhum documento emitido encontrado para o paciente pesquisado."
                }
              />
            }
          />
        </section>
      </motion.div>

      <Dialog open={Boolean(viewingDoc)} onOpenChange={(open) => !open && setViewingDoc(null)}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>{viewingDoc?.title ?? "Documento Clínico"}</DialogTitle>
            <DialogDescription>
              Visualização somente leitura — emitido para{" "}
              <strong>{viewingDoc?.patient_name ?? "Paciente"}</strong>
            </DialogDescription>
          </DialogHeader>
          {viewingDoc && (
            <div className="flex flex-col gap-4">
              <div className={styles.previewPaper}>
                <div className={styles.previewBanner}>
                  <img
                    src="/calazans-logo.png"
                    alt="Calazans Medicina e Diagnóstico"
                    className={styles.previewLogo}
                  />
                  <div>
                    <p className={styles.previewClinicName}>Calazans Medicina e Diagnóstico</p>
                    <p className={styles.previewClinicSub}>
                      Ultrassonografia · Exames Laboratoriais · Consultas Especializadas · (61)
                      3637-3733
                    </p>
                  </div>
                </div>
                <div className={styles.previewBody}>
                  <div>
                    {viewingDoc.title !== (DOC_TYPE_LABELS[viewingDoc.type] ?? viewingDoc.type) && (
                      <span className={styles.previewType}>
                        {DOC_TYPE_LABELS[viewingDoc.type] ?? viewingDoc.type}
                      </span>
                    )}
                    <h3 className={styles.previewTitle}>{viewingDoc.title}</h3>
                  </div>

                  <div className={styles.previewPatientBox}>
                    <span>
                      <strong>Paciente:</strong> {viewingDoc.patient_name ?? "—"}
                    </span>
                    <span>
                      <strong>Data:</strong>{" "}
                      {viewingDoc.issued_at
                        ? new Date(viewingDoc.issued_at).toLocaleDateString("pt-BR")
                        : "—"}
                    </span>
                  </div>

                  <div className={styles.previewContent}>{viewingDoc.content}</div>

                  <div className={styles.previewSignature}>
                    <span className={styles.signatureLine} />
                    <strong className={styles.signatureDoctor}>
                      {viewingDoc.doctor_name ?? "Médico Responsável"}
                    </strong>
                    <span className={styles.signatureCrm}>
                      {viewingDoc.doctor_crm
                        ? /^crm\s*[-:]/i.test(viewingDoc.doctor_crm.trim())
                          ? viewingDoc.doctor_crm.trim().replace(/^crm\s*:\s*/i, "CRM - ")
                          : `CRM - ${viewingDoc.doctor_crm.trim()}`
                        : "CRM - —"}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex justify-end gap-2">
                <Button type="button" variant="outline" onClick={() => setViewingDoc(null)}>
                  Fechar
                </Button>
                <Button
                  type="button"
                  onClick={() => {
                    void handleDownloadIssuedPdf(viewingDoc);
                  }}
                >
                  <Printer className="h-4 w-4" />
                  Imprimir PDF
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <ConfirmDialog
        open={Boolean(deletingDoc)}
        onOpenChange={(open) => !open && setDeletingDoc(null)}
        title="Excluir documento clínico?"
        description={`Você está excluindo "${deletingDoc?.title ?? "este documento"}" emitido para ${deletingDoc?.patient_name ?? "o paciente"}. Esta ação não pode ser desfeita.`}
        confirmLabel="Excluir documento"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deletingDoc) deleteMutation.mutate(deletingDoc);
        }}
      />
    </ClinicLayout>
  );
}
