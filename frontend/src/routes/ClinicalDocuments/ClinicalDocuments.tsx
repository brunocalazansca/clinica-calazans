import { useEffect, useMemo, useState } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { motion } from "framer-motion";
import { z } from "zod";
import {
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Clock,
  Copy,
  Download,
  Eye,
  FileBadge2,
  FileCheck2,
  FilePenLine,
  FileText,
  Loader2,
  Plus,
  Printer,
  Search,
  ShieldAlert,
  ShieldCheck,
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
import { DateInput } from "@/components/DateInput/DateInput";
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
import { ClinicalDocumentPreview } from "@/components/ClinicalDocumentPreview/ClinicalDocumentPreview";
import { clinicHead } from "@/lib/clinic-head";
import { formatDateBr } from "@/lib/date";
import {
  CLINIC_IDENTITY,
  PRESCRIPTION_COPIES,
  composeStructuredCertificateText,
  DOC_TYPE_LABELS,
  formatDoctorCrm,
  getCurrentTimeHHMM,
  getTodayIsoDate,
  isPrescriptionType,
  numberToPortugueseWords,
  resolveDocumentTemplate,
  type ClinicalBuyerInfo,
  type ClinicalDocumentPdfSettings,
  type ClinicalDocumentTemplate,
  type ClinicalDocumentType,
  type SecondViaLayout,
} from "@/lib/clinic-identity";
import { clinicalDocumentPdf } from "@/lib/clinicalDocumentPdf";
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
} from "@/services/clinicalDocumentsService";
import { protocolsService } from "@/services/protocolsService";
import { reviewsService } from "@/services/reviewsService";
import { cn } from "@/lib/utils";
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
      "Emita receitas, atestados e laudos em papel timbrado com pré-visualização fiel e PDF assinado.",
    ),
  pendingComponent: () => <LoadingSkeleton variant="page" />,
  component: ClinicalDocumentsPage,
});

interface MedicationItem {
  id: string;
  name: string;
  dosage: string;
  period: string;
}

const TEMPLATE_CARDS: Array<{
  template: ClinicalDocumentTemplate;
  defaultType: ClinicalDocumentType;
  label: string;
  description: string;
  icon: typeof FileText;
}> = [
  {
    template: "receituario_simples",
    defaultType: "receituario",
    label: "Receituário Simples",
    description: "Folha timbrada · receitas, laudos e solicitações",
    icon: FileText,
  },
  {
    template: "receituario_controle_especial",
    defaultType: "receituario_controle_especial",
    label: "Controle Especial",
    description: "2 vias (Farmácia e Paciente) + comprador",
    icon: ShieldCheck,
  },
  {
    template: "atestado_medico",
    defaultType: "atestado",
    label: "Atestado Médico",
    description: "Dias de repouso por extenso e CID opcional",
    icon: FileBadge2,
  },
  {
    template: "atestado_comparecimento",
    defaultType: "atestado_comparecimento",
    label: "Comparecimento",
    description: "Declaração de consulta médica por período",
    icon: Clock,
  },
];

const SIMPLE_SUBTYPES: Array<{ type: ClinicalDocumentType; label: string }> = [
  { type: "receituario", label: "Receituário Simples" },
  { type: "laudo", label: "Laudo Clínico" },
  { type: "encaminhamento", label: "Encaminhamento" },
  { type: "solicitacao_exame", label: "Solicitação de Exame" },
];

const PERIOD_PRESETS = ["Matutino", "Vespertino", "Integral"];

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

  // Common form state
  const [patientId, setPatientId] = useState(search.patientId ?? "");
  const [doctorId, setDoctorId] = useState(search.doctorId ?? "");
  const [visitId] = useState<string | null>(search.visitId ?? null);
  const [docType, setDocType] = useState<ClinicalDocumentType>("receituario");
  const [protocolId, setProtocolId] = useState<string>("");
  const [title, setTitle] = useState("");
  const [medications, setMedications] = useState<MedicationItem[]>([]);
  const [content, setContent] = useState("");

  // Structured model fields (persisted in pdf_settings)
  const [patientAddress, setPatientAddress] = useState("");
  const [secondViaLayout, setSecondViaLayout] = useState<SecondViaLayout>("separate_pages");
  const [showBuyerSection, setShowBuyerSection] = useState(false);
  const [buyerInfo, setBuyerInfo] = useState<ClinicalBuyerInfo>({
    name: "",
    rg: "",
    address: "",
    city: "",
    uf: "",
    phone: "",
  });

  const [attendanceDate, setAttendanceDate] = useState(() => getTodayIsoDate());
  const [attendanceTime, setAttendanceTime] = useState(() => getCurrentTimeHHMM());
  const [restDays, setRestDays] = useState<string>("1");
  const [restDaysText, setRestDaysText] = useState<string>("um");
  const [authorizeCid, setAuthorizeCid] = useState(false);
  const [cidCode, setCidCode] = useState("");
  const [cityUf, setCityUf] = useState<string>(CLINIC_IDENTITY.cityUf);
  const [attendancePeriod, setAttendancePeriod] = useState<string>("Matutino");

  // List & dialogs
  const [listSearch, setListSearch] = useState("");
  const [pdfBusy, setPdfBusy] = useState(false);
  const [deletingDoc, setDeletingDoc] = useState<ClinicalDocumentItem | null>(null);
  const [viewingDoc, setViewingDoc] = useState<ClinicalDocumentItem | null>(null);

  const activeTemplate = resolveDocumentTemplate(docType);
  const showMedications = isPrescriptionType(docType);

  const effectiveDoctorId = ownDoctor?.id ?? doctorId;
  const selectedPatient = patients.find((p) => p.id === patientId);
  const selectedDoctor = doctors.find((d) => d.id === effectiveDoctorId);

  const parsedRestDays = useMemo(() => {
    if (restDays.trim() === "") return null;
    const n = Number.parseInt(restDays, 10);
    return Number.isNaN(n) || n < 0 ? null : n;
  }, [restDays]);

  const currentPdfSettings = useMemo<ClinicalDocumentPdfSettings>(() => {
    const base: ClinicalDocumentPdfSettings = {
      template: activeTemplate,
      paper: "a4",
      show_header: true,
      show_signature: true,
    };

    if (activeTemplate === "receituario_controle_especial") {
      const cleanedBuyer: ClinicalBuyerInfo = {};
      if (buyerInfo.name?.trim()) cleanedBuyer.name = buyerInfo.name.trim();
      if (buyerInfo.rg?.trim()) cleanedBuyer.rg = buyerInfo.rg.trim();
      if (buyerInfo.address?.trim()) cleanedBuyer.address = buyerInfo.address.trim();
      if (buyerInfo.city?.trim()) cleanedBuyer.city = buyerInfo.city.trim();
      if (buyerInfo.uf?.trim()) cleanedBuyer.uf = buyerInfo.uf.trim().toUpperCase();
      if (buyerInfo.phone?.trim()) cleanedBuyer.phone = buyerInfo.phone.trim();

      return {
        ...base,
        patient_address: patientAddress.trim(),
        include_second_via: true,
        second_via_layout: secondViaLayout,
        copies: [...PRESCRIPTION_COPIES],
        ...(Object.keys(cleanedBuyer).length > 0 ? { buyer_info: cleanedBuyer } : {}),
        ...(medications.length > 0
          ? {
              medications: medications.map(({ name, dosage, period }) => ({
                name,
                dosage,
                period,
              })),
            }
          : {}),
      };
    }

    if (activeTemplate === "atestado_medico") {
      return {
        ...base,
        attendance_date: attendanceDate,
        attendance_time: attendanceTime,
        rest_days: parsedRestDays,
        rest_days_text: restDaysText.trim(),
        authorize_cid: authorizeCid,
        cid_code: authorizeCid ? cidCode.trim() : "",
        city_uf: cityUf.trim() || CLINIC_IDENTITY.cityUf,
      };
    }

    if (activeTemplate === "atestado_comparecimento") {
      return {
        ...base,
        attendance_date: attendanceDate,
        attendance_period: attendancePeriod.trim(),
      };
    }

    return {
      ...base,
      ...(showMedications
        ? {
            include_second_via: true,
            copies: [...PRESCRIPTION_COPIES],
          }
        : {}),
      ...(showMedications && medications.length > 0
        ? {
            medications: medications.map(({ name, dosage, period }) => ({
              name,
              dosage,
              period,
            })),
          }
        : {}),
    };
  }, [
    activeTemplate,
    patientAddress,
    secondViaLayout,
    buyerInfo,
    medications,
    attendanceDate,
    attendanceTime,
    parsedRestDays,
    restDaysText,
    authorizeCid,
    cidCode,
    cityUf,
    attendancePeriod,
    showMedications,
  ]);

  const composedContent = useMemo(() => {
    const pName = String(selectedPatient?.["full_name"] ?? "");
    if (docType === "atestado") {
      return composeStructuredCertificateText("atestado", pName, currentPdfSettings, content);
    }
    if (docType === "atestado_comparecimento") {
      return composeStructuredCertificateText(
        "atestado_comparecimento",
        pName,
        currentPdfSettings,
        content,
      );
    }
    return composeDocumentContent(showMedications ? medications : [], content);
  }, [docType, selectedPatient, currentPdfSettings, content, showMedications, medications]);

  const resolvedTitle = title.trim() || DOC_TYPE_LABELS[docType];

  function handleSelectTemplate(nextType: ClinicalDocumentType) {
    setDocType(nextType);
    if (!isPrescriptionType(nextType)) {
      setMedications([]);
    }
    if (!protocolId || protocolId === "none") {
      setTitle("");
    }
  }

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

  function handleRestDaysChange(raw: string) {
    setRestDays(raw);
    const n = Number.parseInt(raw, 10);
    if (!Number.isNaN(n) && n >= 0 && n <= 365) {
      setRestDaysText(numberToPortugueseWords(n));
    } else if (raw.trim() === "") {
      setRestDaysText("");
    }
  }

  useEffect(() => {
    if (search.patientId) setPatientId(search.patientId);
    if (search.doctorId && !ownDoctor) setDoctorId(search.doctorId);
  }, [search.doctorId, search.patientId, ownDoctor]);

  useEffect(() => {
    if (ownDoctor) setDoctorId(ownDoctor.id);
  }, [ownDoctor]);

  useEffect(() => {
    const addr = selectedPatient?.["address"];
    if (typeof addr === "string" && addr.trim()) {
      setPatientAddress(addr.trim());
    }
  }, [selectedPatient]);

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

  const issueMutation = useMutation({
    mutationFn: () =>
      clinicalDocumentsService.create({
        visit_id: visitId,
        patient_id: patientId,
        doctor_id: effectiveDoctorId,
        protocol_id: protocolId && protocolId !== "none" ? protocolId : null,
        type: docType,
        title: resolvedTitle,
        content: composedContent.trim(),
        pdf_settings: currentPdfSettings,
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
    if (protocol.category === "receituario") {
      if (!isPrescriptionType(docType)) setDocType("receituario");
    }
    if (protocol.category === "atestado") {
      setDocType("atestado");
      setMedications([]);
    }
    toast.info(`Modelo "${protocol.title}" carregado no editor.`);
  }

  function validateBeforeExportOrIssue(requirePatientAndDoctor: boolean): boolean {
    if (requirePatientAndDoctor && (!patientId || !effectiveDoctorId)) {
      toast.error("Selecione o paciente e o médico emissor.");
      return false;
    }

    if (docType === "atestado") {
      if (!attendanceDate) {
        toast.error("Informe a data do atendimento para o atestado médico.");
        return false;
      }
      if (parsedRestDays === null || parsedRestDays <= 0) {
        toast.error("Informe a quantidade de dias de repouso.");
        return false;
      }
      return true;
    }

    if (docType === "atestado_comparecimento") {
      if (!attendanceDate || !attendancePeriod.trim()) {
        toast.error("Informe a data da consulta e o período de comparecimento.");
        return false;
      }
      return true;
    }

    if (!composedContent.trim()) {
      toast.error(
        showMedications
          ? "Adicione pelo menos um medicamento ou preencha a prescrição."
          : "Preencha o conteúdo do documento antes de continuar.",
      );
      return false;
    }

    return true;
  }

  async function handleGeneratePreviewPdf(mode: "save" | "print" = "save") {
    if (!validateBeforeExportOrIssue(false)) return;
    setPdfBusy(true);
    try {
      await clinicalDocumentPdf(
        {
          type: docType,
          title: resolvedTitle,
          typeLabel: DOC_TYPE_LABELS[docType],
          content: composedContent.trim(),
          patientName: String(selectedPatient?.["full_name"] ?? ""),
          patientCpf: selectedPatient?.["cpf"] ? String(selectedPatient["cpf"]) : null,
          doctorName: String(selectedDoctor?.["full_name"] ?? "Médico Responsável"),
          doctorCrm: selectedDoctor?.["crm"] ? String(selectedDoctor["crm"]) : null,
          doctorSpecialty: selectedDoctor?.["specialty"] ? String(selectedDoctor["specialty"]) : null,
          pdfSettings: currentPdfSettings,
          ...(docType === "solicitacao_exame"
            ? {
                portalAccess: {
                  username: selectedPatient?.["username"]
                    ? String(selectedPatient["username"])
                    : null,
                },
              }
            : {}),
        },
        { mode },
      );
      toast.success(
        isPrescriptionType(docType)
          ? mode === "print"
            ? "Receituário preparado para impressão em 2 vias (1ª Farmácia · 2ª Paciente)."
            : "PDF gerado em 2 vias (1ª Farmácia · 2ª Paciente)."
          : mode === "print"
            ? "Documento preparado para impressão em papel timbrado."
            : "PDF gerado em papel timbrado com assinatura médica.",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Não foi possível gerar o PDF.");
    } finally {
      setPdfBusy(false);
    }
  }

  async function handleDownloadIssuedPdf(doc: ClinicalDocumentItem, mode: "save" | "print" = "save") {
    try {
      const payload = await clinicalDocumentsService.getPdfPayload(doc.id);
      await clinicalDocumentPdf(
        {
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
          ...(payload.document.type === "solicitacao_exame"
            ? {
                portalAccess: {
                  username: payload.patient.username ?? null,
                },
              }
            : {}),
        },
        { mode },
      );
      toast.success(
        mode === "print"
          ? "Documento emitido aberto para impressão."
          : "PDF do documento emitido baixado.",
      );
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Falha ao baixar PDF.");
    }
  }

  function loadDocumentIntoEditor(doc: ClinicalDocumentItem) {
    const s = doc.pdf_settings ?? {};
    setPatientId(doc.patient_id);
    setDoctorId(ownDoctor?.id ?? doc.doctor_id);
    setDocType(doc.type);
    setTitle(doc.title);

    if (Array.isArray(s.medications) && isPrescriptionType(doc.type)) {
      setMedications(
        s.medications.map((m) => ({
          id: crypto.randomUUID(),
          name: m.name ?? "",
          dosage: m.dosage ?? "",
          period: m.period ?? "",
        })),
      );
      setContent("");
    } else {
      setMedications([]);
      setContent(
        doc.type === "atestado" || doc.type === "atestado_comparecimento" ? "" : doc.content,
      );
    }

    setPatientAddress(s.patient_address ?? "");
    setSecondViaLayout(s.second_via_layout ?? "separate_pages");
    if (s.buyer_info) {
      setBuyerInfo({
        name: s.buyer_info.name ?? "",
        rg: s.buyer_info.rg ?? "",
        address: s.buyer_info.address ?? "",
        city: s.buyer_info.city ?? "",
        uf: s.buyer_info.uf ?? "",
        phone: s.buyer_info.phone ?? "",
      });
      setShowBuyerSection(true);
    } else {
      setBuyerInfo({ name: "", rg: "", address: "", city: "", uf: "", phone: "" });
      setShowBuyerSection(false);
    }

    if (s.attendance_date) setAttendanceDate(s.attendance_date);
    if (s.attendance_time) setAttendanceTime(s.attendance_time);
    if (typeof s.rest_days === "number") {
      setRestDays(String(s.rest_days));
      setRestDaysText(s.rest_days_text ?? numberToPortugueseWords(s.rest_days));
    }
    setAuthorizeCid(Boolean(s.authorize_cid));
    setCidCode(s.cid_code ?? "");
    setCityUf(s.city_uf || CLINIC_IDENTITY.cityUf);
    if (s.attendance_period) setAttendancePeriod(s.attendance_period);

    toast.info("Documento carregado para visualização no editor.");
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
      d.title.toLowerCase().includes(term) ||
      String(DOC_TYPE_LABELS[d.type] ?? "")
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
      render: (r) => r.doctor_name ?? "—",
    },
    {
      key: "issued_at",
      label: "Emissão",
      render: (r) => formatDateBr(r.issued_at),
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
            title={
              isPrescriptionType(r.type)
                ? "Imprimir em 2 vias (1ª Farmácia · 2ª Paciente)"
                : "Imprimir documento"
            }
            aria-label="Imprimir documento"
            data-tooltip="Imprimir"
            onClick={() => {
              void handleDownloadIssuedPdf(r, "print");
            }}
          >
            <Printer className="h-4 w-4" />
          </button>
          <button
            type="button"
            className={styles.docIconBtn}
            title={
              isPrescriptionType(r.type)
                ? "Baixar PDF em 2 vias (1ª Farmácia · 2ª Paciente)"
                : "Baixar PDF"
            }
            aria-label="Baixar PDF"
            data-tooltip="Baixar PDF"
            onClick={() => {
              void handleDownloadIssuedPdf(r, "save");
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
              ? "Escolha o padrão de papel timbrado, preencha os campos do documento e exporte o PDF assinado."
              : "Pesquise pelo nome do paciente para visualizar e imprimir receitas, atestados e laudos emitidos."
          }
        />

        {canCreateDocument && (
          <div className={styles.editorGrid}>
            {/* Left: Model Selector + Dynamic Form */}
            <section className={styles.card}>
              <form
                className={styles.form}
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!validateBeforeExportOrIssue(true)) return;
                  issueMutation.mutate();
                }}
              >
                {/* Visual 4-Template Selector */}
                <div className={styles.selectorBlock}>
                  <Label className={styles.selectorHeading}>Modelo de documento</Label>
                  <div className={styles.templateGrid} role="radiogroup" aria-label="Modelo de documento">
                    {TEMPLATE_CARDS.map((card) => {
                      const Icon = card.icon;
                      const isSelected = activeTemplate === card.template;
                      return (
                        <button
                          key={card.template}
                          type="button"
                          role="radio"
                          aria-checked={isSelected}
                          className={cn(
                            styles.templateCard,
                            isSelected && styles.templateCardActive,
                          )}
                          onClick={() => handleSelectTemplate(card.defaultType)}
                        >
                          <div className={styles.templateCardHeader}>
                            <span className={styles.templateIcon}>
                              <Icon className="h-4 w-4" />
                            </span>
                            <span className={styles.templateLabel}>{card.label}</span>
                          </div>
                          <span className={styles.templateDesc}>{card.description}</span>
                        </button>
                      );
                    })}
                  </div>

                  {/* Subtype pills when Folha Timbrada (Receituário Simples) is selected */}
                  {activeTemplate === "receituario_simples" && (
                    <div className={styles.subtypeBar} role="group" aria-label="Finalidade da folha timbrada">
                      {SIMPLE_SUBTYPES.map((sub) => (
                        <button
                          key={sub.type}
                          type="button"
                          className={cn(
                            styles.subtypePill,
                            docType === sub.type && styles.subtypePillActive,
                          )}
                          onClick={() => handleSelectTemplate(sub.type)}
                        >
                          {sub.label}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                {/* Patient & Doctor */}
                <div className={styles.twoCols}>
                  <div className={styles.field}>
                    <Label>Paciente</Label>
                    <Select value={patientId} onValueChange={setPatientId}>
                      <SelectTrigger aria-label="Paciente">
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
                      <SelectTrigger aria-label="Médico Emissor">
                        <SelectValue placeholder="Selecione o médico" />
                      </SelectTrigger>
                      <SelectContent>
                        {doctors.map((d) => (
                          <SelectItem key={d.id} value={d.id}>
                            {String(d["full_name"])}
                            {d["crm"] ? ` · ${formatDoctorCrm(String(d["crm"]))}` : ""}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                {/* Optional Protocol Selector */}
                <div className={styles.twoCols}>
                  <div className={styles.field}>
                    <Label>Protocolo clínico (opcional)</Label>
                    <Select value={protocolId} onValueChange={handleSelectProtocol}>
                      <SelectTrigger aria-label="Protocolo clínico">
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

                  {activeTemplate === "receituario_simples" && docType !== "receituario" && (
                    <div className={styles.field}>
                      <Label htmlFor="doc-title">Título do documento</Label>
                      <Input
                        id="doc-title"
                        placeholder={DOC_TYPE_LABELS[docType]}
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                      />
                    </div>
                  )}

                  {activeTemplate === "receituario_controle_especial" && (
                    <div className={styles.field}>
                      <Label htmlFor="patient-address">Endereço do paciente</Label>
                      <Input
                        id="patient-address"
                        placeholder="Rua, quadra, lote, bairro e cidade"
                        value={patientAddress}
                        onChange={(e) => setPatientAddress(e.target.value)}
                      />
                    </div>
                  )}
                </div>

                {/* MODELO 2 SPECIFIC: 2-Via PDF Layout & Optional Buyer Identification */}
                {activeTemplate === "receituario_controle_especial" && (
                  <div className={styles.structuredPanel}>
                    <div className={styles.field}>
                      <Label>Disposição das 2 vias na impressão / PDF</Label>
                      <div className={styles.radioPills}>
                        <button
                          type="button"
                          className={cn(
                            styles.subtypePill,
                            secondViaLayout === "separate_pages" && styles.subtypePillActive,
                          )}
                          onClick={() => setSecondViaLayout("separate_pages")}
                        >
                          Páginas separadas (A4)
                        </button>
                        <button
                          type="button"
                          className={cn(
                            styles.subtypePill,
                            secondViaLayout === "side_by_side" && styles.subtypePillActive,
                          )}
                          onClick={() => setSecondViaLayout("side_by_side")}
                        >
                          Lado a lado (A4 paisagem)
                        </button>
                      </div>
                    </div>

                    <button
                      type="button"
                      className={styles.collapseToggle}
                      onClick={() => setShowBuyerSection((prev) => !prev)}
                    >
                      <span>Identificação do Comprador (opcional — preenchimento prévio)</span>
                      {showBuyerSection ? (
                        <ChevronUp className="h-4 w-4" />
                      ) : (
                        <ChevronDown className="h-4 w-4" />
                      )}
                    </button>

                    {showBuyerSection && (
                      <div className={styles.buyerGrid}>
                        <div className={styles.field}>
                          <Label htmlFor="buyer-name">Nome do comprador</Label>
                          <Input
                            id="buyer-name"
                            placeholder="Opcional (ou deixar em branco)"
                            value={buyerInfo.name ?? ""}
                            onChange={(e) =>
                              setBuyerInfo((prev) => ({ ...prev, name: e.target.value }))
                            }
                          />
                        </div>
                        <div className={styles.field}>
                          <Label htmlFor="buyer-rg">Identidade (RG)</Label>
                          <Input
                            id="buyer-rg"
                            placeholder="Número do RG"
                            value={buyerInfo.rg ?? ""}
                            onChange={(e) =>
                              setBuyerInfo((prev) => ({ ...prev, rg: e.target.value }))
                            }
                          />
                        </div>
                        <div className={styles.fieldFull}>
                          <Label htmlFor="buyer-address">Endereço do comprador</Label>
                          <Input
                            id="buyer-address"
                            placeholder="Logradouro, quadra, número"
                            value={buyerInfo.address ?? ""}
                            onChange={(e) =>
                              setBuyerInfo((prev) => ({ ...prev, address: e.target.value }))
                            }
                          />
                        </div>
                        <div className={styles.field}>
                          <Label htmlFor="buyer-city">Cidade</Label>
                          <Input
                            id="buyer-city"
                            placeholder="Planaltina"
                            value={buyerInfo.city ?? ""}
                            onChange={(e) =>
                              setBuyerInfo((prev) => ({ ...prev, city: e.target.value }))
                            }
                          />
                        </div>
                        <div className={styles.twoColsCompact}>
                          <div className={styles.field}>
                            <Label htmlFor="buyer-uf">UF</Label>
                            <Input
                              id="buyer-uf"
                              maxLength={2}
                              placeholder="GO"
                              value={buyerInfo.uf ?? ""}
                              onChange={(e) =>
                                setBuyerInfo((prev) => ({
                                  ...prev,
                                  uf: e.target.value.toUpperCase(),
                                }))
                              }
                            />
                          </div>
                          <div className={styles.field}>
                            <Label htmlFor="buyer-phone">Telefone</Label>
                            <Input
                              id="buyer-phone"
                              placeholder="(61) 99999-9999"
                              value={buyerInfo.phone ?? ""}
                              onChange={(e) =>
                                setBuyerInfo((prev) => ({ ...prev, phone: e.target.value }))
                              }
                            />
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* MODELO 3 SPECIFIC: Atestado Médico */}
                {activeTemplate === "atestado_medico" && (
                  <div className={styles.structuredPanel}>
                    <div className={styles.twoCols}>
                      <div className={styles.field}>
                        <Label htmlFor="att-date">Data do atendimento</Label>
                        <DateInput
                          id="att-date"
                          value={attendanceDate}
                          onChange={setAttendanceDate}
                        />
                      </div>
                      <div className={styles.field}>
                        <Label htmlFor="att-time">Horário do atendimento</Label>
                        <Input
                          id="att-time"
                          type="time"
                          value={attendanceTime}
                          onChange={(e) => setAttendanceTime(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className={styles.twoCols}>
                      <div className={styles.field}>
                        <Label htmlFor="rest-days">Dias de repouso</Label>
                        <Input
                          id="rest-days"
                          type="number"
                          min={0}
                          max={365}
                          placeholder="Ex.: 3"
                          value={restDays}
                          onChange={(e) => handleRestDaysChange(e.target.value)}
                        />
                      </div>
                      <div className={styles.field}>
                        <Label htmlFor="rest-days-text">Dias por extenso</Label>
                        <Input
                          id="rest-days-text"
                          placeholder="Ex.: três"
                          value={restDaysText}
                          onChange={(e) => setRestDaysText(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className={styles.cidSection}>
                      <div className={styles.cidToggleRow}>
                        <Label>Autorizo colocar o CID?</Label>
                        <div className={styles.radioPills} role="radiogroup" aria-label="Autorizo colocar o CID">
                          <button
                            type="button"
                            role="radio"
                            aria-checked={authorizeCid}
                            className={cn(
                              styles.subtypePill,
                              authorizeCid && styles.subtypePillActive,
                            )}
                            onClick={() => setAuthorizeCid(true)}
                          >
                            Sim
                          </button>
                          <button
                            type="button"
                            role="radio"
                            aria-checked={!authorizeCid}
                            className={cn(
                              styles.subtypePill,
                              !authorizeCid && styles.subtypePillActive,
                            )}
                            onClick={() => {
                              setAuthorizeCid(false);
                              setCidCode("");
                            }}
                          >
                            Não
                          </button>
                        </div>
                      </div>

                      <div className={styles.twoCols}>
                        <div className={styles.field}>
                          <Label htmlFor="cid-code">Código CID</Label>
                          <Input
                            id="cid-code"
                            placeholder={authorizeCid ? "Ex.: J06.9" : "Autorização desmarcada"}
                            disabled={!authorizeCid}
                            value={cidCode}
                            onChange={(e) => setCidCode(e.target.value.toUpperCase())}
                          />
                        </div>
                        <div className={styles.field}>
                          <Label htmlFor="city-uf">Local (Cidade-UF)</Label>
                          <Input
                            id="city-uf"
                            placeholder={CLINIC_IDENTITY.cityUf}
                            value={cityUf}
                            onChange={(e) => setCityUf(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* MODELO 4 SPECIFIC: Atestado de Comparecimento */}
                {activeTemplate === "atestado_comparecimento" && (
                  <div className={styles.structuredPanel}>
                    <div className={styles.twoCols}>
                      <div className={styles.field}>
                        <Label htmlFor="comp-date">Data da consulta</Label>
                        <DateInput
                          id="comp-date"
                          value={attendanceDate}
                          onChange={setAttendanceDate}
                        />
                      </div>
                      <div className={styles.field}>
                        <Label htmlFor="comp-period">Período</Label>
                        <Input
                          id="comp-period"
                          placeholder="Ex.: Matutino ou 08:00 às 10:30"
                          value={attendancePeriod}
                          onChange={(e) => setAttendancePeriod(e.target.value)}
                        />
                      </div>
                    </div>

                    <div className={styles.radioPills}>
                      {PERIOD_PRESETS.map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={cn(
                            styles.subtypePill,
                            attendancePeriod === preset && styles.subtypePillActive,
                          )}
                          onClick={() => setAttendancePeriod(preset)}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* Medications builder — ONLY for prescription types (Receituário Simples & Controle Especial) */}
                {showMedications && (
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

                {/* Main Textarea (Prescrição / Conteúdo / Observações adicionais) */}
                <div className={styles.field}>
                  <Label htmlFor="doc-content">
                    {docType === "atestado" || docType === "atestado_comparecimento"
                      ? "Observações adicionais (opcional)"
                      : showMedications
                        ? "Prescrição / Orientações"
                        : "Conteúdo do documento"}
                  </Label>
                  <Textarea
                    id="doc-content"
                    rows={docType === "atestado" || docType === "atestado_comparecimento" ? 3 : 8}
                    placeholder={
                      docType === "atestado" || docType === "atestado_comparecimento"
                        ? "Informações complementares opcionais…"
                        : showMedications
                          ? "Digite a prescrição, posologia ou orientações ao paciente…"
                          : "Digite o texto completo do documento clínico…"
                    }
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                  />
                </div>

                <div className={styles.actions}>
                  {showMedications && (
                    <span className={styles.twoViaPill} data-testid="editor-two-via-badge">
                      <Copy className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      Impressão/PDF em 2 vias: 1ª Farmácia · 2ª Paciente
                    </span>
                  )}
                  <div className={styles.actionsButtons}>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pdfBusy}
                      onClick={() => {
                        void handleGeneratePreviewPdf("print");
                      }}
                    >
                      {pdfBusy ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <Printer className="h-4 w-4" />
                      )}
                      Imprimir
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      disabled={pdfBusy}
                      onClick={() => {
                        void handleGeneratePreviewPdf("save");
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
                        <FileCheck2 className="h-4 w-4" />
                      )}
                      Salvar e Emitir
                    </Button>
                  </div>
                </div>
              </form>
            </section>

            {/* Right: Live Printable Letterhead Preview */}
            <ClinicalDocumentPreview
              type={docType}
              title={resolvedTitle}
              content={composedContent}
              patientName={selectedPatient?.["full_name"] ? String(selectedPatient["full_name"]) : ""}
              patientCpf={selectedPatient?.["cpf"] ? String(selectedPatient["cpf"]) : null}
              doctorName={selectedDoctor?.["full_name"] ? String(selectedDoctor["full_name"]) : ""}
              doctorCrm={selectedDoctor?.["crm"] ? String(selectedDoctor["crm"]) : null}
              doctorSpecialty={
                selectedDoctor?.["specialty"] ? String(selectedDoctor["specialty"]) : null
              }
              pdfSettings={currentPdfSettings}
            />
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
                    ? "Buscar documentos emitidos por paciente, tipo ou título…"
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
                        onClick: () => loadDocumentIntoEditor(doc),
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
                    ? "Selecione um modelo acima para emitir o primeiro receituário, atestado ou laudo."
                    : "Nenhum documento emitido encontrado para o paciente pesquisado."
                }
              />
            }
          />
        </section>
      </motion.div>

      {/* Read-only Issued Document Modal */}
      <Dialog open={Boolean(viewingDoc)} onOpenChange={(open) => !open && setViewingDoc(null)}>
        <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>{viewingDoc?.title ?? "Documento Clínico"}</DialogTitle>
            <DialogDescription>
              Visualização somente leitura — emitido para{" "}
              <strong>{viewingDoc?.patient_name ?? "Paciente"}</strong>
            </DialogDescription>
          </DialogHeader>
          {viewingDoc && (
            <div className="flex flex-col gap-4">
              <ClinicalDocumentPreview
                type={viewingDoc.type}
                title={viewingDoc.title}
                content={viewingDoc.content}
                patientName={viewingDoc.patient_name}
                doctorName={viewingDoc.doctor_name}
                doctorCrm={viewingDoc.doctor_crm ?? null}
                doctorSpecialty={viewingDoc.doctor_specialty ?? null}
                issuedAt={viewingDoc.issued_at}
                pdfSettings={viewingDoc.pdf_settings ?? null}
                sticky={false}
              />
              <div className="flex flex-wrap justify-end gap-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    void handleDownloadIssuedPdf(viewingDoc, "print");
                  }}
                >
                  <Printer className="h-4 w-4" />
                  Imprimir
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => {
                    void handleDownloadIssuedPdf(viewingDoc, "save");
                  }}
                >
                  <Download className="h-4 w-4" />
                  Baixar PDF
                </Button>
                <Button type="button" onClick={() => setViewingDoc(null)}>
                  Fechar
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
        description={
          deletingDoc
            ? `Deseja excluir "${deletingDoc.title}" emitido para ${deletingDoc.patient_name ?? "este paciente"}? Esta ação não pode ser desfeita.`
            : ""
        }
        confirmLabel="Excluir"
        destructive
        loading={deleteMutation.isPending}
        onConfirm={() => {
          if (deletingDoc) deleteMutation.mutate(deletingDoc);
        }}
      />
    </ClinicLayout>
  );
}
