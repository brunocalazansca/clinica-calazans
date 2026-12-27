import { useEffect, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { z } from "zod";
import {
  ClipboardCheck,
  Download,
  FilePenLine,
  FileText,
  Loader2,
  Search,
  ShieldAlert,
} from "lucide-react";
import { toast } from "sonner";
import { ClinicLayout } from "@/components/ClinicLayout/ClinicLayout";
import { PageHeader } from "@/components/PageHeader/PageHeader";
import { DataTable, type DataColumn } from "@/components/DataTable/DataTable";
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
import { clinicHead } from "@/lib/clinic-head";
import { clinicalDocumentPdf } from "@/lib/clinic-pdf";
import { enforceModuleAccess, requireAuth, useClinic, useLookupTable } from "@/lib/clinic-query";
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

function ClinicalDocumentsPage() {
  const clinic = useClinic();
  const search = Route.useSearch();
  const queryClient = useQueryClient();

  const canCreateDocument = hasCapability(clinic.role, "canCreateClinicalDocument");
  const canRequestReview = hasCapability(clinic.role, "canRequestReview");

  const patients = useLookupTable("patients", canCreateDocument);
  const doctors = useLookupTable("doctors", canCreateDocument);

  const [patientId, setPatientId] = useState(search.patientId ?? "");
  const [doctorId, setDoctorId] = useState(search.doctorId ?? "");
  const [visitId] = useState<string | null>(search.visitId ?? null);
  const [docType, setDocType] = useState<ClinicalDocumentType>("receituario");
  const [protocolId, setProtocolId] = useState<string>("none");
  const [title, setTitle] = useState("Receituário Médico");
  const [content, setContent] = useState("");
  const [listSearch, setListSearch] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);

  useEffect(() => {
    if (search.patientId) setPatientId(search.patientId);
    if (search.doctorId) setDoctorId(search.doctorId);
  }, [search.doctorId, search.patientId]);

  useEffect(() => {
    if (!patientId && patients[0]?.id) setPatientId(patients[0].id);
  }, [patientId, patients]);

  useEffect(() => {
    if (!doctorId && doctors[0]?.id) setDoctorId(doctors[0].id);
  }, [doctorId, doctors]);

  const docsQuery = useQuery({
    queryKey: ["clinical-documents"],
    queryFn: () => clinicalDocumentsService.list(),
  });

  const protocolsQuery = useQuery({
    queryKey: ["clinical-protocols", "active"],
    enabled: canCreateDocument,
    queryFn: () => protocolsService.list({ active: true }),
  });

  const selectedPatient = patients.find((p) => p.id === patientId);
  const selectedDoctor = doctors.find((d) => d.id === doctorId);

  const issueMutation = useMutation({
    mutationFn: () =>
      clinicalDocumentsService.create({
        visit_id: visitId,
        patient_id: patientId,
        doctor_id: doctorId,
        protocol_id: protocolId !== "none" ? protocolId : null,
        type: docType,
        title: title.trim(),
        content: content.trim(),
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
    if (protocol.category === "atestado") setDocType("atestado");
    toast.info(`Modelo "${protocol.title}" carregado no editor.`);
  }

  async function handleGeneratePreviewPdf() {
    if (!title.trim() || !content.trim()) {
      toast.error("Preencha o título e o conteúdo antes de gerar o PDF.");
      return;
    }
    setPdfBusy(true);
    try {
      await clinicalDocumentPdf({
        title: title.trim(),
        typeLabel: DOC_TYPE_LABELS[docType],
        content,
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
    if (!listSearch) return true;
    const term = listSearch.toLowerCase();
    return (
      d.title.toLowerCase().includes(term) ||
      String(d.patient_name ?? "")
        .toLowerCase()
        .includes(term)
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
      label: "Documento",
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
              : "Consulte e imprima receitas, atestados e laudos já emitidos pelo corpo clínico para entrega ao paciente."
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
                if (!patientId || !doctorId || !title.trim() || !content.trim()) {
                  toast.error("Preencha paciente, médico, título e conteúdo.");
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
                  <Select value={doctorId} onValueChange={setDoctorId}>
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
                    onValueChange={(v) => setDocType(v as ClinicalDocumentType)}
                  >
                    <SelectTrigger>
                      <SelectValue />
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
                      <SelectValue placeholder="Usar modelo pronto" />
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

              <div className={styles.field}>
                <Label htmlFor="doc-title">Título do documento</Label>
                <Input
                  id="doc-title"
                  placeholder="Ex.: Receituário Médico"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                />
              </div>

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
                <span className={styles.previewType}>{DOC_TYPE_LABELS[docType]}</span>
                <h3 className={styles.previewTitle}>{title || "Título do documento"}</h3>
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
                {content || "O texto do documento aparecerá formatado aqui em tempo real."}
              </div>

              <div className={styles.previewSignature}>
                <span className={styles.signatureLine} />
                <strong className={styles.signatureDoctor}>
                  {String(selectedDoctor?.["full_name"] ?? "Médico Responsável")}
                </strong>
                <span className={styles.signatureCrm}>
                  {[selectedDoctor?.["crm"], selectedDoctor?.["specialty"]]
                    .filter(Boolean)
                    .join(" · ") || "CRM"}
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
                placeholder="Buscar documentos emitidos por título ou paciente…"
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
            primaryAction={(doc) => (
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  void handleDownloadIssuedPdf(doc);
                }}
              >
                <Download className="h-3.5 w-3.5" />
                PDF
              </Button>
            )}
            menuActions={(doc) => {
              const actions = [];
              if (canCreateDocument) {
                actions.push({
                  label: "Carregar no editor",
                  icon: FilePenLine,
                  onClick: () => {
                    setPatientId(doc.patient_id);
                    setDoctorId(doc.doctor_id);
                    setDocType(doc.type);
                    setTitle(doc.title);
                    setContent(doc.content);
                    toast.info("Documento carregado para visualização no editor.");
                  },
                });
              }
              if (canRequestReview) {
                actions.push({
                  label: "Solicitar revisão",
                  icon: ClipboardCheck,
                  onClick: () => requestReviewMutation.mutate(doc),
                });
              }
              return actions;
            }}
            empty={
              <EmptyState
                icon={FileText}
                title="Nenhum documento emitido"
                description="Utilize o editor acima para gerar o primeiro receituário, atestado ou laudo."
              />
            }
          />
        </section>
      </motion.div>
    </ClinicLayout>
  );
}
