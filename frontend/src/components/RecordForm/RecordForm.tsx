import { useState, useEffect } from "react";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Eye, FileText, Loader2, Save, ShieldCheck, Upload } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/Dialog/Dialog";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/Sheet/Sheet";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/Select/Select";
import { Input } from "@/components/Input/Input";
import { DateInput } from "@/components/DateInput/DateInput";
import { Button } from "@/components/Button/Button";
import { Label } from "@/components/Label/Label";
import { Textarea } from "@/components/Textarea/Textarea";
import { Switch } from "@/components/Switch/Switch";
import { ClockDisplay } from "@/components/ClockDisplay/ClockDisplay";
import { ConfirmDialog } from "@/components/ConfirmDialog/ConfirmDialog";
import { formatDateBr } from "@/lib/date";
import type { PatientPortalCredentialsInfo } from "@/components/PatientPortalCredentialsDialog/PatientPortalCredentialsDialog";
import type { ExamRequestProtocolInput } from "@/lib/clinic-pdf";
import {
  invalidateClinicTable,
  lookupTableQuery,
  resolveName,
  STATIC_CATALOG_STALE_TIME,
  upsertLookupTableRow,
  useClinic,
  useLookupTable,
} from "@/lib/clinic-query";
import { getRoleLabel, hasCapability } from "@/lib/permissions";
import {
  leaveCoverage,
  modules,
  money,
  overtime,
  today,
  totals,
  type ClinicData,
  type Row,
  type Table,
} from "@/lib/clinic";
import {
  getClinicMetrics,
  getExamFileUrl,
  getLeaveCalendar,
  getModuleRecords,
  punchClock,
  saveClinicRecord,
  setCachedAuthUser,
} from "@/lib/api";
import { formatCurrencyInput, maskCpf, maskPhone, parseCurrencyInput } from "@/lib/masks";
import { useDebounce } from "@/hooks/useDebounce";
import { clinicalDemoStore } from "@/services/clinicalDemoStore";
import type { QueuePriority, QueueServiceType } from "@/services/queueService";
import { cn } from "@/lib/utils";
import styles from "./RecordForm.module.scss";

type Field = {
  key: string;
  label: string;
  section?: string;
  placeholder?: string;
  type?: string;
  mask?: "cpf" | "phone" | "currency" | "pin";
  options?: string[];
  ref?: Table;
  required?: boolean;
};

const patient: Field = {
  key: "patient_id",
  label: "Paciente",
  section: "Vínculo",
  ref: "patients",
  required: true,
};
const doctor: Field = {
  key: "doctor_id",
  label: "Médico",
  section: "Vínculo",
  ref: "doctors",
  required: true,
};
const employee: Field = {
  key: "employee_id",
  label: "Funcionário",
  section: "Colaborador",
  ref: "employees",
  required: true,
};

export const CLINICAL_EXAM_FIXED_PRICE = 150;
export const CLINICAL_EXAM_DEFAULT_TITLE = "Exame Clínico";

export const fieldMap: Record<string, Field[]> = {
  pacientes: [
    {
      key: "full_name",
      label: "Nome completo",
      section: "Identificação",
      placeholder: "Ex.: Ana Paula Ferreira",
      required: true,
    },
    {
      key: "cpf",
      label: "CPF",
      section: "Identificação",
      placeholder: "000.000.000-00",
      mask: "cpf",
      required: true,
    },
    {
      key: "birth_date",
      label: "Data de nascimento",
      section: "Identificação",
      type: "date",
      required: true,
    },
    {
      key: "phone",
      label: "Telefone para contato",
      section: "Contato",
      placeholder: "(61) 99999-9999",
      mask: "phone",
      required: true,
    },
  ],
  medicos: [
    {
      key: "full_name",
      label: "Nome completo",
      section: "Dados do profissional",
      placeholder: "Ex.: Dr. Roberto Mendes",
      required: true,
    },
    {
      key: "crm",
      label: "CRM",
      section: "Dados do profissional",
      placeholder: "CRM-GO 12345",
      required: true,
    },
    {
      key: "specialty",
      label: "Especialidade",
      section: "Dados do profissional",
      placeholder: "Ex.: Ultrassonografia",
      required: true,
    },
    {
      key: "cpf",
      label: "CPF",
      section: "Dados pessoais e acesso",
      placeholder: "000.000.000-00",
      mask: "cpf",
      required: true,
    },
    {
      key: "phone",
      label: "Telefone / WhatsApp",
      section: "Dados pessoais e acesso",
      placeholder: "(61) 99999-0000",
      mask: "phone",
      required: true,
    },
    {
      key: "email",
      label: "E-mail de acesso (Google)",
      section: "Dados pessoais e acesso",
      placeholder: "medico@gmail.com",
      type: "email",
      required: true,
    },
    {
      key: "quick_pin",
      label: "PIN rápido (4 a 6 dígitos)",
      section: "Dados pessoais e acesso",
      placeholder: "••••",
      mask: "pin",
      required: true,
    },
    {
      key: "password",
      label: "Senha de acesso",
      section: "Dados pessoais e acesso",
      placeholder: "Mínimo 6 caracteres",
      type: "password",
      required: true,
    },
    {
      key: "password_confirmation",
      label: "Confirmar senha",
      section: "Dados pessoais e acesso",
      placeholder: "Repita a senha",
      type: "password",
      required: true,
    },
    { key: "active", label: "Médico ativo", section: "Disponibilidade", type: "switch" },
  ],
  agenda: [
    patient,
    doctor,
    {
      key: "scheduled_date",
      label: "Data",
      section: "Atendimento",
      type: "date",
      required: true,
    },
    {
      key: "scheduled_time",
      label: "Horário",
      section: "Atendimento",
      type: "time",
      required: true,
    },
    {
      key: "exam_or_consult_type",
      label: "Tipo",
      section: "Atendimento",
      options: ["Consulta", "Ultrassom"],
    },
    {
      key: "status",
      label: "Status",
      section: "Atendimento",
      options: ["Solicitado", "Confirmado", "Em atendimento", "Concluído", "Cancelado"],
    },
    {
      key: "notes",
      label: "Observações",
      section: "Detalhes",
      placeholder: "Informações de preparo ou contato…",
      type: "textarea",
    },
  ],
  resultados: [
    patient,
    {
      key: "category",
      label: "Categoria",
      section: "Vínculo",
      options: ["Laboratorial", "Ultrassonografia", "Clínico"],
      required: true,
    },
    doctor,
    { key: "exam_date", label: "Data do exame", section: "Dados do laudo", type: "date", required: true },
    {
      key: "title",
      label: "Nome do exame",
      section: "Dados do laudo",
      placeholder: "Ex.: Ultrassonografia Abdominal Total",
    },
    {
      key: "status",
      label: "Status",
      section: "Dados do laudo",
      options: ["Em análise", "Entregue", "Aguardando", "Realizado", "Disponível"],
    },
    {
      key: "notes",
      label: "Observações",
      section: "Detalhes",
      placeholder: "Anotações internas sobre o laudo…",
      type: "textarea",
    },
  ],
  procedimentos: [
    {
      key: "name",
      label: "Nome do procedimento",
      section: "Identificação",
      placeholder: "Ex.: Hemograma Completo",
      required: true,
    },
    {
      key: "financial_category",
      label: "Categoria financeira",
      section: "Identificação",
      options: ["Laboratorial", "Clínico", "Ultrassonografia"],
    },
    {
      key: "price_cash",
      label: "Valor em dinheiro ou PIX (1 exame)",
      section: "Tabela de preços",
      type: "number",
      mask: "currency",
      required: true,
    },
    {
      key: "price_card",
      label: "Valor no cartão (1 exame)",
      section: "Tabela de preços",
      type: "number",
      mask: "currency",
      required: true,
    },
    {
      key: "price_cash_bundle",
      label: "Dinheiro ou PIX (2+ exames)",
      section: "Tabela de preços",
      type: "number",
      mask: "currency",
    },
    {
      key: "price_card_bundle",
      label: "Cartão (2+ exames)",
      section: "Tabela de preços",
      type: "number",
      mask: "currency",
    },
    { key: "active", label: "Procedimento ativo", section: "Disponibilidade", type: "switch" },
  ],
  financeiro: [
    patient,
    {
      key: "payment_method",
      label: "Forma de pagamento",
      section: "Pagamento",
      options: ["Dinheiro", "Cartão"],
    },
    {
      key: "transaction_date",
      label: "Data do recebimento",
      section: "Pagamento",
      type: "date",
      required: true,
    },
    {
      key: "notes",
      label: "Observações",
      section: "Detalhes",
      placeholder: "Comprovante ou nota adicional…",
      type: "textarea",
    },
  ],
  caixa: [
    {
      key: "closing_date",
      label: "Data do fechamento",
      section: "Conferência do dia",
      type: "date",
      required: true,
    },
    {
      key: "declared_cash",
      label: "Conferido em dinheiro ou PIX",
      section: "Valores conferidos",
      type: "number",
      mask: "currency",
      required: true,
    },
    {
      key: "declared_card",
      label: "Conferido em cartão",
      section: "Valores conferidos",
      type: "number",
      mask: "currency",
      required: true,
    },
    {
      key: "notes",
      label: "Observações do fechamento",
      section: "Detalhes",
      placeholder: "Justifique qualquer diferença se houver…",
      type: "textarea",
    },
  ],
  funcionarios: [
    {
      key: "full_name",
      label: "Nome completo",
      section: "Dados pessoais",
      placeholder: "Ex.: Carla Mendes",
      required: true,
    },
    {
      key: "cpf",
      label: "CPF",
      section: "Dados pessoais",
      placeholder: "000.000.000-00",
      mask: "cpf",
      required: true,
    },
    {
      key: "phone",
      label: "Telefone / WhatsApp",
      section: "Dados pessoais",
      placeholder: "(61) 99999-0000",
      mask: "phone",
      required: true,
    },
    {
      key: "email",
      label: "E-mail de acesso (Google)",
      section: "Acesso ao sistema",
      placeholder: "colaborador@gmail.com",
      type: "email",
      required: true,
    },
    {
      key: "quick_pin",
      label: "PIN rápido (4 a 6 dígitos)",
      section: "Acesso ao sistema",
      placeholder: "••••",
      mask: "pin",
      required: true,
    },
    {
      key: "password",
      label: "Senha de acesso",
      section: "Acesso ao sistema",
      placeholder: "Mínimo 6 caracteres",
      type: "password",
      required: true,
    },
    {
      key: "password_confirmation",
      label: "Confirmar senha",
      section: "Acesso ao sistema",
      placeholder: "Repita a senha",
      type: "password",
      required: true,
    },
    {
      key: "base_salary",
      label: "Salário base",
      section: "Contrato e remuneração",
      type: "number",
      mask: "currency",
      required: true,
    },
    {
      key: "hire_date",
      label: "Data de admissão",
      section: "Contrato e remuneração",
      type: "date",
      required: true,
    },
    {
      key: "expected_lunch_out",
      label: "Saída padrão almoço",
      section: "Jornada padrão (8h)",
      type: "time",
      required: true,
    },
    {
      key: "expected_clock_out",
      label: "Saída padrão expediente",
      section: "Jornada padrão (8h)",
      type: "time",
      required: true,
    },
    { key: "active", label: "Técnico ativo", section: "Jornada padrão (8h)", type: "switch" },
  ],
  folgas: [
    employee,
    { key: "off_date", label: "Data da folga", section: "Agendamento", type: "date", required: true },
    {
      key: "deduct_from_overtime",
      label: "Abater 8h do banco de horas",
      section: "Agendamento",
      type: "switch",
    },
    {
      key: "notes",
      label: "Motivo / observações",
      section: "Detalhes",
      placeholder: "Informe o motivo da solicitação…",
      type: "textarea",
    },
  ],
  vales: [
    employee,
    {
      key: "amount",
      label: "Valor solicitado",
      section: "Adiantamento",
      type: "number",
      mask: "currency",
      required: true,
    },
    {
      key: "request_date",
      label: "Data da solicitação",
      section: "Adiantamento",
      type: "date",
      required: true,
    },
    {
      key: "reason",
      label: "Motivo",
      section: "Detalhes",
      placeholder: "Descreva brevemente o motivo…",
      type: "textarea",
      required: true,
    },
  ],
  horarios: [
    doctor,
    { key: "specific_date", label: "Data específica (opcional)", section: "Frequência", type: "date" },
    {
      key: "day_of_week",
      label: "Dia recorrente",
      section: "Frequência",
      options: ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"],
    },
    { key: "start_time", label: "Início", section: "Janela de atendimento", type: "time", required: true },
    { key: "end_time", label: "Fim", section: "Janela de atendimento", type: "time", required: true },
    {
      key: "service_type",
      label: "Tipo de atendimento",
      section: "Configuração",
      options: ["Consulta", "Ultrassom"],
    },
    {
      key: "slot_duration_minutes",
      label: "Duração (min)",
      section: "Configuração",
      type: "number",
      required: true,
    },
    {
      key: "has_ultrasound",
      label: "Atendimento de ultrassom",
      section: "Configuração",
      type: "switch",
    },
    { key: "active", label: "Horário ativo", section: "Configuração", type: "switch" },
  ],
  usuarios: [
    { key: "user_id", label: "Usuário", section: "Acesso", ref: "profiles", required: true },
    {
      key: "role",
      label: "Perfil de permissão",
      section: "Acesso",
      options: ["admin", "recepcao", "medico"],
    },
  ],
  ponto: [
    employee,
    { key: "entry_date", label: "Data do ponto", section: "Ajuste manual", type: "date", required: true },
    { key: "clock_in", label: "Entrada", section: "Marcações", type: "time" },
    { key: "lunch_out", label: "Saída almoço", section: "Marcações", type: "time" },
    { key: "lunch_in", label: "Retorno almoço", section: "Marcações", type: "time" },
    { key: "clock_out", label: "Saída final", section: "Marcações", type: "time" },
    {
      key: "notes",
      label: "Justificativa do ajuste",
      section: "Auditoria",
      placeholder: "Descreva o motivo da correção manual…",
      type: "textarea",
      required: true,
    },
  ],
};

function effectiveCatalogPrice(
  item: Row,
  paymentMethod: string,
  selectedCount: number,
): number {
  const isCash = paymentMethod === "Dinheiro";
  const primary = Number(isCash ? (item["price_cash"] ?? 0) : (item["price_card"] ?? 0));
  const rawBundle = isCash
    ? item["price_cash_bundle"]
    : (item["price_card_bundle"] ?? item["price_cash_bundle"]);
  if (rawBundle === null || rawBundle === undefined || rawBundle === "") {
    return primary;
  }
  const bundle = Number(rawBundle);
  if (Number.isNaN(bundle)) return primary;
  return selectedCount >= 2 ? Math.min(primary, bundle) : Math.max(primary, bundle);
}

function generateDemoPatientCredentials(fullName: string): {
  username: string;
  password: string;
} {
  const tokens = fullName
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .split(/\s+/)
    .map((p) => p.replace(/[^a-z0-9]/g, ""))
    .filter(Boolean);
  const username =
    tokens.length === 0
      ? "paciente"
      : tokens.length === 1
        ? tokens[0]!
        : `${tokens[0]}.${tokens[tokens.length - 1]}`;
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let password = "";
  for (let i = 0; i < 8; i++) {
    password += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return { username, password };
}

export function RecordForm({
  slug,
  onClose,
  record,
  initialValues,
  onPatientCreated,
  onExamCreated,
}: {
  slug: string | null;
  onClose: () => void;
  record?: Row | undefined;
  initialValues?: Record<string, string | number | boolean | null> | undefined;
  onPatientCreated?: ((info: PatientPortalCredentialsInfo) => void) | undefined;
  onExamCreated?: ((info: ExamRequestProtocolInput) => void) | undefined;
}) {
  const data = useClinic();
  const query = useQueryClient();
  const [values, setValues] = useState<Record<string, string | number | boolean | null>>({});
  const [file, setFile] = useState<File | null>(null);
  const [hasReportInHand, setHasReportInHand] = useState(false);
  const [sendToQueue, setSendToQueue] = useState(true);
  const [queuePriority, setQueuePriority] = useState<QueuePriority>("normal");
  const [registerInCash, setRegisterInCash] = useState(true);
  const [examPaymentMethod, setExamPaymentMethod] = useState<"Dinheiro" | "Cartão">("Dinheiro");
  const [selectedCatalogExamIds, setSelectedCatalogExamIds] = useState<string[]>([]);
  const [selectedFinanceCatalogIds, setSelectedFinanceCatalogIds] = useState<string[]>([]);
  const [catalogSearch, setCatalogSearch] = useState("");
  const [confirmCashClose, setConfirmCashClose] = useState(false);
  const [punchingKind, setPunchingKind] = useState<string | null>(null);
  const [openingCurrentFile, setOpeningCurrentFile] = useState(false);

  const canManageEmployees = hasCapability(data.role, "canManageEmployees");

  const fields = (fieldMap[slug ?? ""] ?? []).filter(
    (f) =>
      !(slug === "agenda" && data.role === "paciente" && f.key === "status") &&
      !(slug === "resultados" && !record && (f.key === "status" || f.key === "title")) &&
      !(
        slug === "resultados" &&
        f.key === "doctor_id" &&
        (!values["category"] || values["category"] === "Laboratorial")
      ) &&
      !((slug === "folgas" || slug === "vales") && !canManageEmployees && f.key === "employee_id") &&
      !((slug === "funcionarios" || slug === "medicos") && Boolean(record) && ["role", "phone", "quick_pin", "password", "password_confirmation"].includes(f.key)) &&
      !(slug === "medicos" && Boolean(record) && ["cpf"].includes(f.key)),
  );

  useEffect(() => {
    const defaults: Record<string, string | number | boolean | null> = {
      status: slug === "agenda" ? "Solicitado" : slug === "resultados" ? "Em análise" : "Pendente",
      role: slug === "medicos" ? "medico" : slug === "funcionarios" ? "recepcao" : "recepcao",
      payment_method: "Dinheiro",
      financial_category: "Laboratorial",
      category: slug === "resultados" ? "" : "Laboratorial",
      exam_or_consult_type: "Consulta",
      active: true,
      expected_lunch_out: "12:00",
      expected_clock_out: "18:00",
      job_title: "Técnico(a) de Laboratório",
      department: "Recepção",
      daily_hours_target: 8,
      slot_duration_minutes: 30,
      service_type: "Consulta",
      has_ultrasound: false,
      deduct_from_overtime: false,
    };
    fields.forEach((f) => {
      if (f.type === "date" && !["birth_date", "specific_date"].includes(f.key)) {
        defaults[f.key] = today();
      }
      if (
        f.options &&
        defaults[f.key] === undefined &&
        f.key !== "day_of_week" &&
        !(slug === "resultados" && f.key === "category")
      ) {
        defaults[f.key] = f.options[0] ?? "";
      }
    });
    const normalizedRecord =
      slug === "resultados" && record && record["category"] === "Ultrassom"
        ? { ...record, category: "Ultrassonografia" }
        : record;
    setValues({
      ...defaults,
      ...initialValues,
      ...normalizedRecord,
      ...(slug === "horarios" && record && record["day_of_week"] !== null
        ? {
            day_of_week:
              ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"][
                Number(record["day_of_week"])
              ] ?? null,
          }
        : {}),
    });
    setFile(null);
    setHasReportInHand(false);
    setSendToQueue(true);
    setQueuePriority("normal");
    setRegisterInCash(true);
    setExamPaymentMethod("Dinheiro");
    setSelectedCatalogExamIds([]);
    setSelectedFinanceCatalogIds(
      slug === "financeiro" && record?.["exam_catalog_id"]
        ? [String(record["exam_catalog_id"])]
        : [],
    );
    setCatalogSearch("");
    setConfirmCashClose(false);
  }, [slug, record, initialValues]);

  // Proactive ultrasound coverage check for days off
  const offDateStr = slug === "folgas" && values["off_date"] ? String(values["off_date"]) : "";
  const offMonth = offDateStr.slice(0, 7);
  const coverageMonthQuery = useQuery({
    queryKey: ["coverage", offMonth ? `${offMonth}-01` : ""],
    enabled: slug === "folgas" && !data.demo && Boolean(offMonth),
    queryFn: () => getLeaveCalendar(`${offMonth}-01`),
  });
  const dayOffCoverage = offDateStr
    ? data.demo
      ? leaveCoverage(data.rows, offDateStr)
      : (coverageMonthQuery.data?.find((d) => d.day === offDateStr) ?? null)
    : null;
  const ultrasoundBlocked = Boolean(
    dayOffCoverage && dayOffCoverage.ultrasound && !dayOffCoverage.available,
  );

  // Proactive last-admin protection for Gestão de usuários
  const userRolesList = useLookupTable("user_roles", slug === "usuarios");
  const adminUsers = userRolesList.filter((u) => u["role"] === "admin");
  const selectedUserId = String(values["user_id"] ?? record?.["user_id"] ?? record?.id ?? "");
  const selectedUserIsAdmin =
    Boolean(selectedUserId) &&
    adminUsers.some((u) => String(u["user_id"] ?? u.id) === selectedUserId);
  const lastAdminBlocked =
    slug === "usuarios" &&
    selectedUserIsAdmin &&
    adminUsers.length < 2 &&
    values["role"] !== "admin";

  const mutation = useMutation({
    mutationFn: async () => {
      const module = modules.find((m) => m.slug === slug);
      if (!module) throw new Error("Módulo não encontrado.");
      const payload: Record<string, string | number | boolean | string[] | null> = Object.fromEntries(
        fields.map((f) => [
          f.key,
          values[f.key] === "" || values[f.key] === "none" ? null : (values[f.key] ?? null),
        ]),
      );
      if (slug === "financeiro") {
        delete payload["amount"];
        delete payload["financial_category"];
        if (selectedFinanceCatalogIds.length === 0) {
          throw new Error("Selecione ao menos um exame ou procedimento.");
        }
      }
      if (slug === "agenda" && data.role === "paciente") payload["status"] = "Solicitado";
      if (slug === "horarios") {
        if (payload["day_of_week"] !== null) {
          payload["day_of_week"] = [
            "Domingo",
            "Segunda",
            "Terça",
            "Quarta",
            "Quinta",
            "Sexta",
            "Sábado",
          ].indexOf(String(payload["day_of_week"]));
        }
        if (!payload["specific_date"] && payload["day_of_week"] === null) {
          throw new Error("Escolha uma data específica ou um dia da semana recorrente.");
        }
      }
      if (slug === "pacientes") {
        if (!String(payload["birth_date"] ?? "").trim()) {
          throw new Error("Informe a data de nascimento do paciente.");
        }
        if (!String(payload["phone"] ?? "").trim()) {
          throw new Error("Informe o telefone para contato do paciente.");
        }
      }
      if (slug === "funcionarios") {
        payload["job_title"] = String(record?.["job_title"] ?? "Técnico(a) de Laboratório");
        payload["department"] = "Recepção";
        payload["daily_hours_target"] = 8;
        if (!String(payload["email"] ?? "").trim()) {
          throw new Error("Informe o e-mail de acesso do técnico.");
        }
        if (!record) {
          if (!String(payload["phone"] ?? "").trim()) {
            throw new Error("Informe o telefone / WhatsApp do funcionário.");
          }
          if (!/^\d{4,6}$/.test(String(payload["quick_pin"] ?? "").trim())) {
            throw new Error("O PIN rápido deve conter de 4 a 6 dígitos numéricos.");
          }
          const empPassword = String(payload["password"] ?? "");
          if (empPassword.length < 6) {
            throw new Error("A senha de acesso deve ter pelo menos 6 caracteres.");
          }
          if (empPassword !== String(payload["password_confirmation"] ?? "")) {
            throw new Error("A confirmação de senha não confere.");
          }
          payload["role"] = "recepcao";
        }
      }
      if (slug === "medicos") {
        if (!String(payload["email"] ?? "").trim()) {
          throw new Error("Informe o e-mail de acesso do médico.");
        }
        if (!record) {
          if (!String(payload["cpf"] ?? "").trim()) {
            throw new Error("Informe o CPF do médico.");
          }
          if (!String(payload["phone"] ?? "").trim()) {
            throw new Error("Informe o telefone / WhatsApp do médico.");
          }
          if (!/^\d{4,6}$/.test(String(payload["quick_pin"] ?? "").trim())) {
            throw new Error("O PIN rápido deve conter de 4 a 6 dígitos numéricos.");
          }
          const docPassword = String(payload["password"] ?? "");
          if (docPassword.length < 6) {
            throw new Error("A senha de acesso deve ter pelo menos 6 caracteres.");
          }
          if (docPassword !== String(payload["password_confirmation"] ?? "")) {
            throw new Error("A confirmação de senha não confere.");
          }
          payload["role"] = "medico";
        }
      }
      if (slug === "folgas" && ultrasoundBlocked) {
        throw new Error(
          "Não é possível liberar folga neste dia pois há Ultrassom agendado e apenas 1 funcionária escalada.",
        );
      }
      if (slug === "usuarios" && lastAdminBlocked) {
        throw new Error(
          "Não é possível alterar o perfil do único Administrador do sistema. Cadastre ou promova outro Administrador antes de fazer esta alteração.",
        );
      }
      if (
        file &&
        (file.size > 20 * 1024 * 1024 ||
          !["application/pdf", "image/jpeg", "image/png"].includes(file.type))
      ) {
        throw new Error("Envie um arquivo PDF, JPG ou PNG de até 20 MB.");
      }
      if (slug === "resultados") {
        if (payload["category"] === "Laboratorial") {
          payload["doctor_id"] = null;
        }
      }
      if (slug === "resultados" && !record) {
        if (!payload["category"]) {
          throw new Error("Selecione a categoria do exame.");
        }
        if (payload["category"] === "Clínico") {
          payload["title"] = CLINICAL_EXAM_DEFAULT_TITLE;
        } else {
          if (selectedCatalogExamIds.length === 0) {
            throw new Error("Selecione ao menos um exame na lista.");
          }
          payload["title"] = selectedExamCatalogRows
            .map((item) => String(item["name"] ?? ""))
            .filter(Boolean)
            .join(" · ");
          payload["exam_catalog_ids"] = [...selectedCatalogExamIds];
        }
        if (hasReportInHand) {
          if (!file) {
            throw new Error("Selecione o arquivo do laudo antes de salvar.");
          }
          payload["status"] = payload["category"] === "Laboratorial" ? "Entregue" : "Disponível";
        } else {
          payload["status"] =
            payload["category"] === "Laboratorial"
              ? "Em análise"
              : payload["category"] === "Ultrassonografia" || payload["category"] === "Ultrassom"
                ? "Aguardando"
                : "Realizado";
        }
        payload["send_to_queue"] = sendToQueue;
        if (sendToQueue) {
          payload["queue_priority"] = queuePriority;
        }
        payload["register_in_cash"] = registerInCash;
        if (registerInCash) {
          payload["payment_method"] = examPaymentMethod;
          payload["transaction_date"] = today();
        }
      }
      if (slug === "resultados" && record && !String(payload["title"] ?? "").trim()) {
        throw new Error("Informe o nome do exame.");
      }

      if (data.demo) {
        const row = { ...payload, id: record?.id ?? crypto.randomUUID() } as Row;
        let demoCreds: { username: string; password: string } | undefined;
        let demoCreatedFinancialTransactions: Row[] = [];
        if (slug === "pacientes" && !record) {
          demoCreds = generateDemoPatientCredentials(String(payload["full_name"] ?? "Paciente"));
          row["username"] = demoCreds.username;
        }
        if (slug === "resultados" && !record) {
          const txDate = today();
          if (
            registerInCash &&
            data.rows.cash_closings.some((c) => c["closing_date"] === txDate)
          ) {
            throw new Error("Caixa já fechado para esta data.");
          }

          const uploadFile = hasReportInHand ? file : null;
          const isLab = payload["category"] === "Laboratorial";
          const isUsg =
            payload["category"] === "Ultrassonografia" || payload["category"] === "Ultrassom";
          row["status"] = uploadFile
            ? isLab
              ? "Entregue"
              : "Disponível"
            : isLab
              ? "Em análise"
              : isUsg
                ? "Aguardando"
                : "Realizado";
          row["has_file"] = Boolean(uploadFile);
          row["file_name"] = uploadFile ? uploadFile.name : null;
          row["file_path"] = uploadFile ? `demo/${uploadFile.name}` : null;
          if (uploadFile) {
            const nowIso = new Date().toISOString();
            row["released_at"] = nowIso;
            if (isLab) {
              row["delivered_at"] = nowIso;
            }
          } else {
            row["released_at"] = null;
            row["delivered_at"] = null;
          }

          if (registerInCash) {
            if (payload["category"] === "Clínico" && selectedExamCatalogRows.length === 0) {
              demoCreatedFinancialTransactions = [
                {
                  id: crypto.randomUUID(),
                  patient_id: String(payload["patient_id"] ?? ""),
                  exam_catalog_id: null,
                  exam_result_id: row.id,
                  procedure_name: CLINICAL_EXAM_DEFAULT_TITLE,
                  item_label: CLINICAL_EXAM_DEFAULT_TITLE,
                  financial_category: "Clínico",
                  payment_method: examPaymentMethod,
                  amount: CLINICAL_EXAM_FIXED_PRICE,
                  transaction_date: txDate,
                  notes: payload["notes"]
                    ? `Lançamento automático de exame: ${String(payload["notes"])}`
                    : "Lançamento automático via cadastro de exames",
                },
              ];
            } else {
              demoCreatedFinancialTransactions = selectedExamCatalogRows.map((c) => ({
                id: crypto.randomUUID(),
                patient_id: String(payload["patient_id"] ?? ""),
                exam_catalog_id: c.id,
                exam_result_id: row.id,
                procedure_name: String(c["name"] ?? "Exame"),
                financial_category: String(c["financial_category"] ?? "Laboratorial"),
                payment_method: examPaymentMethod,
                amount: effectiveCatalogPrice(c, examPaymentMethod, selectedExamCatalogRows.length),
                transaction_date: txDate,
                notes: payload["notes"]
                  ? `Lançamento automático de exame: ${String(payload["notes"])}`
                  : "Lançamento automático via cadastro de exames",
              }));
            }

            row["registered_in_cash"] = true;
            row["payment_method"] = examPaymentMethod;
            row["financial_total"] = demoCreatedFinancialTransactions.reduce(
              (sum, tx) => sum + Number(tx["amount"] ?? 0),
              0,
            );
            row["transaction_date"] = txDate;
          } else {
            row["registered_in_cash"] = false;
            row["payment_method"] = null;
            row["financial_total"] = 0;
            row["transaction_date"] = null;
          }

          if (sendToQueue) {
            const cat = String(payload["category"] ?? "Laboratorial");
            const mappedService: QueueServiceType =
              cat === "Clínico"
                ? "clinico"
                : cat === "Ultrassonografia" || cat === "Ultrassom"
                  ? "ultrassom"
                  : "laboratorial";
            const pat = data.rows.patients.find((p) => p.id === String(payload["patient_id"] ?? ""));
            const demoDoctorId = payload["doctor_id"] ? String(payload["doctor_id"]) : null;
            const doc = demoDoctorId
              ? data.rows.doctors.find((d) => d.id === demoDoctorId)
              : undefined;
            clinicalDemoStore.queue.unshift({
              id: `q-${Date.now()}`,
              patient_id: String(payload["patient_id"] ?? ""),
              patient_name: String(pat?.["full_name"] ?? "Paciente"),
              patient_cpf: pat?.["cpf"] ? String(pat["cpf"]) : null,
              doctor_id: demoDoctorId,
              doctor_name: doc?.["full_name"] ? String(doc["full_name"]) : null,
              doctor_specialty: doc?.["specialty"] ? String(doc["specialty"]) : null,
              appointment_id: null,
              exam_result_id: row.id,
              exam_result: {
                id: row.id,
                title: String(row["title"] ?? "Exame"),
                category: cat,
                status: String(row["status"] ?? "Em análise"),
                has_file: Boolean(uploadFile),
              },
              visit_id: null,
              service_type: mappedService,
              priority: queuePriority,
              status: "aguardando",
              called_at: null,
              started_at: null,
              finished_at: null,
              notes: payload["notes"] ? String(payload["notes"]) : null,
              created_by: 1,
              created_by_name: data.name,
              created_at: new Date().toISOString(),
            });
            void query.invalidateQueries({ queryKey: ["clinical-queue"] });
            void query.invalidateQueries({ queryKey: ["queue"] });
          }
        }
        if (slug === "caixa") {
          if (data.rows.cash_closings.some((c) => c["closing_date"] === payload["closing_date"])) {
            throw new Error("O caixa desta data já foi fechado.");
          }
          const t = totals(
            data.rows.financial_transactions.filter(
              (t) => t["transaction_date"] === payload["closing_date"],
            ),
          );
          Object.assign(row, {
            closed_by_name: data.name,
            system_total_cash: t.cash,
            system_total_card: t.card,
            created_at: new Date().toISOString(),
          });
        }
        if (slug === "ponto") {
          const e = data.rows.employees.find((e) => e.id === row["employee_id"]);
          row["overtime_minutes"] = overtime(
            String(row["lunch_out"] ?? "") || null,
            String(row["clock_out"] ?? "") || null,
            String(e?.["expected_lunch_out"] ?? "12:00"),
            String(e?.["expected_clock_out"] ?? "18:00"),
          );
        }
        if (slug === "financeiro") {
          if (
            data.rows.cash_closings.some((c) => c["closing_date"] === payload["transaction_date"])
          ) {
            throw new Error("O caixa desta data já foi fechado. Não é possível lançar entradas.");
          }
          const paymentMethod = String(values["payment_method"] ?? "Dinheiro");
          const createdTransactions = selectedFinanceCatalogIds.map((catalogId) => {
            const c = data.rows.exam_catalog.find((item) => item.id === catalogId);
            return {
              ...payload,
              id: crypto.randomUUID(),
              exam_catalog_id: catalogId,
              amount: c ? effectiveCatalogPrice(c, paymentMethod, selectedFinanceCatalogIds.length) : 0,
              financial_category: c?.["financial_category"] ?? "Laboratorial",
            } as Row;
          });
          query.setQueryData<ClinicData>(["clinic"], (old) =>
            old
              ? {
                  ...old,
                  rows: {
                    ...old.rows,
                    financial_transactions: [
                      ...createdTransactions,
                      ...old.rows.financial_transactions,
                    ],
                  },
                }
              : old,
          );
          return { row: createdTransactions[0]!, portalCredentials: undefined };
        }
        query.setQueryData<ClinicData>(["clinic"], (old) =>
          old
            ? {
                ...old,
                rows: {
                  ...old.rows,
                  [module.table]: record
                    ? old.rows[module.table].map((r) => (r.id === record.id ? row : r))
                    : [row, ...old.rows[module.table]],
                  ...(demoCreatedFinancialTransactions.length > 0
                    ? {
                        financial_transactions: [
                          ...demoCreatedFinancialTransactions,
                          ...old.rows.financial_transactions,
                        ],
                      }
                    : {}),
                },
              }
            : old,
        );
        return { row, portalCredentials: demoCreds };
      }

      if (slug === "financeiro" && !record) {
        const savedRow = await saveClinicRecord({
          table: module.table,
          values: {
            ...payload,
            exam_catalog_ids: selectedFinanceCatalogIds,
          },
          file: null,
        });
        return { row: savedRow, portalCredentials: undefined };
      }

      const savedRow = await saveClinicRecord({
        table: module.table,
        values: payload,
        file: slug === "resultados" && (Boolean(record) || hasReportInHand) ? file : null,
        ...(record ? { id: record.id } : {}),
      });
      const rawCreds = (savedRow as unknown as Record<string, unknown>)["portal_credentials"] as
        | { username?: string; password?: string }
        | undefined;
      return {
        row: savedRow,
        portalCredentials:
          rawCreds?.username && rawCreds?.password
            ? { username: rawCreds.username, password: rawCreds.password }
            : undefined,
      };
    },
    onSuccess: (saved) => {
      if (!data.demo) {
        const module = modules.find((m) => m.slug === slug);
        if (module) {
          if (saved?.row) {
            upsertLookupTableRow(query, module.table, saved.row);
          }
          invalidateClinicTable(query, module.table);
          if (slug === "resultados") {
            void query.invalidateQueries({ queryKey: ["clinical-queue"] });
            void query.invalidateQueries({ queryKey: ["queue"] });
            void query.invalidateQueries({ queryKey: ["dashboard"] });
          }
          if (slug === "funcionarios" || slug === "medicos") {
            invalidateClinicTable(query, "user_roles");
          }
        }
        if (slug === "usuarios" && selectedUserId === data.userId) {
          setCachedAuthUser(null);
          void query.invalidateQueries({ queryKey: ["clinic"] });
        }
      }
      const paymentLabel = examPaymentMethod === "Dinheiro" ? "Dinheiro ou PIX" : "Cartão";
      const examSuccessToast =
        registerInCash && sendToQueue
          ? `Exame cadastrado, lançado no caixa em ${paymentLabel} e enviado para a Fila de Atendimento.`
          : registerInCash
            ? `Exame cadastrado e lançado no caixa em ${paymentLabel}.`
            : sendToQueue
              ? "Exame cadastrado e paciente enviado para a Fila de Atendimento."
              : "Exame cadastrado com sucesso.";
      toast.success(
        slug === "caixa"
          ? "Fechamento de caixa concluído com sucesso."
          : slug === "resultados" && !record
            ? examSuccessToast
            : data.demo
              ? "Registro atualizado na visualização."
              : "Registro salvo com sucesso.",
      );
      if (slug === "pacientes" && !record && saved?.portalCredentials) {
        onPatientCreated?.({
          patientName: String(saved.row["full_name"] ?? values["full_name"] ?? "Paciente"),
          patientCpf: saved.row["cpf"]
            ? String(saved.row["cpf"])
            : values["cpf"]
              ? String(values["cpf"])
              : null,
          username: saved.portalCredentials.username,
          password: saved.portalCredentials.password,
        });
      }
      if (slug === "resultados" && !record && saved) {
        const savedPatientId = String(saved.row["patient_id"] ?? values["patient_id"] ?? "");
        const savedDoctorId = String(saved.row["doctor_id"] ?? values["doctor_id"] ?? "");
        const cachedPatient = data.rows.patients.find((p) => p.id === savedPatientId);
        const selectedNames = selectedExamCatalogRows
          .map((item) => String(item["name"] ?? ""))
          .filter(Boolean);
        onExamCreated?.({
          patientName: String(
            saved.row["patient_name"] ??
              cachedPatient?.["full_name"] ??
              resolveName(data, "patients", savedPatientId),
          ),
          patientCpf: saved.row["patient_cpf"]
            ? String(saved.row["patient_cpf"])
            : cachedPatient?.["cpf"]
              ? String(cachedPatient["cpf"])
              : null,
          patientUsername: saved.row["patient_username"]
            ? String(saved.row["patient_username"])
            : cachedPatient?.["username"]
              ? String(cachedPatient["username"])
              : null,
          patientPassword: saved.row["patient_portal_password"]
            ? String(saved.row["patient_portal_password"])
            : null,
          examTitle: String(saved.row["title"] ?? values["title"] ?? "Exame"),
          ...(selectedNames.length > 0 ? { examTitles: selectedNames } : {}),
          category: String(saved.row["category"] ?? values["category"] ?? "Laboratorial"),
          examDate: String(saved.row["exam_date"] ?? values["exam_date"] ?? today()),
          doctorName: saved.row["doctor_name"]
            ? String(saved.row["doctor_name"])
            : savedDoctorId
              ? String(resolveName(data, "doctors", savedDoctorId) ?? "") || null
              : null,
          status: String(
            saved.row["status"] ??
              (values["category"] === "Laboratorial"
                ? hasReportInHand
                  ? "Entregue"
                  : "Em análise"
                : hasReportInHand
                  ? "Disponível"
                  : values["category"] === "Ultrassonografia" || values["category"] === "Ultrassom"
                    ? "Aguardando"
                    : "Realizado"),
          ),
          notes: saved.row["notes"]
            ? String(saved.row["notes"])
            : values["notes"]
              ? String(values["notes"])
              : null,
        });
      }
      setConfirmCashClose(false);
      onClose();
    },
    onError: (e) => {
      setConfirmCashClose(false);
      toast.error(e.message);
    },
  });

  const examCatalogEnabled = slug === "financeiro" || (slug === "resultados" && !record);
  const examCatalogQuery = useQuery({
    ...lookupTableQuery("exam_catalog"),
    enabled: examCatalogEnabled && !data.demo,
  });
  const examCatalog = data.demo ? data.rows.exam_catalog : (examCatalogQuery.data ?? []);
  const examCatalogLoading = !data.demo && examCatalogEnabled && examCatalogQuery.isPending;
  const selectedExamCategory = slug === "resultados" ? String(values["category"] ?? "") : "";
  const catalogTerm = catalogSearch.trim().toLowerCase();
  const categoryCatalogExams = examCatalog.filter((c) => {
    if (c["active"] === false) return false;
    const fc = String(c["financial_category"] ?? "");
    const matchesCategory =
      selectedExamCategory === "Laboratorial"
        ? fc === "Laboratorial"
        : selectedExamCategory === "Ultrassonografia"
          ? fc === "Imagem" || fc === "Ultrassonografia" || fc === "Ultrassom"
          : false;
    if (!matchesCategory) return false;
    if (!catalogTerm) return true;
    return String(c["name"] ?? "").toLowerCase().includes(catalogTerm);
  });
  const totalCatalogExamsForCategory = examCatalog.filter((c) => {
    if (c["active"] === false) return false;
    const fc = String(c["financial_category"] ?? "");
    if (selectedExamCategory === "Laboratorial") return fc === "Laboratorial";
    if (selectedExamCategory === "Ultrassonografia") {
      return fc === "Imagem" || fc === "Ultrassonografia" || fc === "Ultrassom";
    }
    return false;
  }).length;
  const selectedExamCatalogRows = selectedCatalogExamIds
    .map((id) => examCatalog.find((c) => c.id === id))
    .filter((row): row is Row => Boolean(row));
  const selectedExamEstimatedTotal =
    selectedExamCategory === "Clínico" && selectedExamCatalogRows.length === 0
      ? CLINICAL_EXAM_FIXED_PRICE
      : selectedExamCatalogRows.reduce(
          (sum, item) =>
            sum + effectiveCatalogPrice(item, examPaymentMethod, selectedExamCatalogRows.length),
          0,
        );
  const hasExamBundleDiscount =
    selectedExamCatalogRows.length >= 2 &&
    selectedExamCatalogRows.some((item) => {
      const single = effectiveCatalogPrice(item, examPaymentMethod, 1);
      const bundle = effectiveCatalogPrice(item, examPaymentMethod, selectedExamCatalogRows.length);
      return bundle < single;
    });

  const activeFinanceCatalog = examCatalog.filter((c) => {
    if (c["active"] === false) return false;
    if (!catalogTerm) return true;
    return (
      String(c["name"] ?? "").toLowerCase().includes(catalogTerm) ||
      String(c["financial_category"] ?? "").toLowerCase().includes(catalogTerm)
    );
  });
  const selectedFinanceProcedures = selectedFinanceCatalogIds
    .map((id) => examCatalog.find((c) => c.id === id))
    .filter((row): row is Row => Boolean(row));
  const financePaymentMethod = String(values["payment_method"] ?? "Dinheiro");
  const selectedFinanceTotal = selectedFinanceProcedures.reduce(
    (sum, item) =>
      sum + effectiveCatalogPrice(item, financePaymentMethod, selectedFinanceProcedures.length),
    0,
  );
  const cashMetrics = useQuery({
    queryKey: ["metrics", "finance", "cash-form", values["closing_date"]],
    enabled: slug === "caixa" && !data.demo && Boolean(values["closing_date"]),
    queryFn: () => getClinicMetrics(String(values["closing_date"]), "finance"),
  });
  const cash = totals(
    (data.demo ? data.rows.financial_transactions : (cashMetrics.data?.finance ?? [])).filter(
      (r) => r["transaction_date"] === values["closing_date"],
    ),
  );

  // Group fields by section for clean visual separation
  const groupedSections: Array<{ title: string; fields: Field[] }> = [];
  for (const field of fields) {
    const title = field.section ?? "Informações";
    const last = groupedSections[groupedSections.length - 1];
    if (last && last.title === title) {
      last.fields.push(field);
    } else {
      groupedSections.push({ title, fields: [field] });
    }
  }

  const punchEmployees = useLookupTable("employees", slug === "punch" && canManageEmployees);
  const punchEntries = useLookupTable("time_entries", slug === "punch");

  // Quick Punch Dialog
  if (slug === "punch") {
    const me = canManageEmployees
      ? punchEmployees.find((e) => String(e["user_id"] ?? e["profile_id"] ?? "") === data.userId)
      : undefined;
    const todayEntry = punchEntries.find((r) =>
      me ? r["employee_id"] === me.id && r["entry_date"] === today() : r["entry_date"] === today(),
    );
    const steps: ReadonlyArray<readonly ["clock_in" | "lunch_out" | "lunch_in" | "clock_out", string]> = [
      ["clock_in", "Entrada"],
      ["lunch_out", "Saída almoço"],
      ["lunch_in", "Retorno almoço"],
      ["clock_out", "Saída final"],
    ];
    const nextStep = steps.find(([k]) => !todayEntry?.[k])?.[0] ?? null;

    return (
      <Dialog open onOpenChange={(v) => !v && onClose()}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Registrar ponto</DialogTitle>
            <DialogDescription>Siga a ordem das marcações da sua jornada.</DialogDescription>
          </DialogHeader>
          <div className={styles.punchBody}>
            <ClockDisplay centered />
            <div className={styles.punchGrid}>
              {steps.map(([kind, label]) => {
                const done = Boolean(todayEntry?.[kind]);
                const isNext = nextStep === kind;
                return (
                  <Button
                    key={kind}
                    variant={isNext ? "default" : "outline"}
                    disabled={Boolean(punchingKind) || done}
                    className={styles.punchBtn}
                    onClick={async () => {
                      setPunchingKind(kind);
                      try {
                        if (data.demo) {
                          toast.success(`${label} registrada com sucesso.`);
                        } else {
                          await punchClock(kind);
                          invalidateClinicTable(query, "time_entries");
                          toast.success(`${label} registrada com sucesso.`);
                        }
                        onClose();
                      } catch (e) {
                        toast.error(
                          e instanceof Error ? e.message : "Não foi possível registrar o ponto.",
                        );
                      } finally {
                        setPunchingKind(null);
                      }
                    }}
                  >
                    {punchingKind === kind ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : done ? (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                    ) : null}
                    {label}
                  </Button>
                );
              })}
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  const sheetTitle = record
    ? "Editar registro"
    : (modules.find((m) => m.slug === slug)?.action ?? "Novo registro");

  const useModalDialog =
    slug === "medicos" ||
    slug === "funcionarios" ||
    slug === "pacientes" ||
    slug === "resultados";

  const cashDiffCash = Number(values["declared_cash"] ?? 0) - cash.cash;
  const cashDiffCard = Number(values["declared_card"] ?? 0) - cash.card;

  const formElement = (
          <form
            id="clinic-record-form"
            onSubmit={(e) => {
              e.preventDefault();
              if (slug === "caixa") {
                setConfirmCashClose(true);
                return;
              }
              mutation.mutate();
            }}
            className={styles.form}
          >
            <div className={styles.formBody}>
              {groupedSections.map((group, idx) => (
                <div
                  key={`${group.title}-${idx}`}
                  className={cn(idx > 0 && styles.sectionDivider)}
                >
                  <h3 className={styles.sectionTitle}>{group.title}</h3>
                  <div className={styles.fieldsGrid}>
                    {group.fields.map((f) => (
                      <div
                        key={f.key}
                        className={cn(
                          styles.field,
                          (f.type === "textarea" || f.type === "switch") && styles.fieldFull,
                        )}
                      >
                        {f.type === "switch" ? (
                          <div className={styles.switchBox}>
                            <Label htmlFor={f.key}>{f.label}</Label>
                            <Switch
                              id={f.key}
                              checked={Boolean(values[f.key])}
                              onCheckedChange={(v) => setValues({ ...values, [f.key]: v })}
                            />
                          </div>
                        ) : (
                          <>
                            <Label htmlFor={f.key}>
                              {f.label}
                              {f.required && <span className={styles.requiredMark}>*</span>}
                            </Label>
                            {f.ref ? (
                              <ReferenceSelect
                                field={f}
                                value={String(values[f.key] ?? "")}
                                onChange={(v) => setValues({ ...values, [f.key]: v })}
                              />
                            ) : f.options ? (
                              <Select
                                value={String(values[f.key] ?? "")}
                                onValueChange={(v) => {
                                  setValues({
                                    ...values,
                                    [f.key]: v,
                                    ...(slug === "resultados" &&
                                    f.key === "category" &&
                                    v === "Laboratorial"
                                      ? { doctor_id: null }
                                      : {}),
                                  });
                                  if (slug === "resultados" && f.key === "category") {
                                    setSelectedCatalogExamIds([]);
                                    setCatalogSearch("");
                                    if (v === "Clínico") {
                                      setHasReportInHand(false);
                                      setFile(null);
                                      setSendToQueue(true);
                                    }
                                  }
                                }}
                                required={f.required ?? false}
                              >
                                <SelectTrigger id={f.key}>
                                  <SelectValue placeholder="Selecione" />
                                </SelectTrigger>
                                <SelectContent>
                                  {(slug === "resultados" && f.key === "status"
                                    ? values["category"] === "Laboratorial"
                                      ? ["Em análise", "Entregue"]
                                      : values["category"] === "Ultrassonografia" ||
                                          values["category"] === "Ultrassom"
                                        ? ["Aguardando", "Realizado", "Disponível"]
                                        : ["Realizado", "Disponível"]
                                    : f.options
                                  ).map((o) => (
                                    <SelectItem key={o} value={o}>
                                      {f.key === "role"
                                        ? getRoleLabel(o)
                                        : f.key === "payment_method" && o === "Dinheiro"
                                          ? "Dinheiro ou PIX"
                                          : o}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : f.type === "textarea" ? (
                              <Textarea
                                id={f.key}
                                rows={3}
                                placeholder={f.placeholder}
                                value={String(values[f.key] ?? "")}
                                required={f.required ?? false}
                                onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                              />
                            ) : f.mask === "currency" ? (
                              <div className={styles.currencyWrap}>
                                <span className={styles.currencyPrefix}>R$</span>
                                <Input
                                  id={f.key}
                                  inputMode="numeric"
                                  placeholder="0,00"
                                  required={f.required ?? false}
                                  className={styles.currencyInput}
                                  value={formatCurrencyInput(values[f.key])}
                                  onChange={(e) =>
                                    setValues({
                                      ...values,
                                      [f.key]: parseCurrencyInput(e.target.value),
                                    })
                                  }
                                />
                              </div>
                            ) : f.type === "date" ? (
                              <DateInput
                                id={f.key}
                                required={f.required ?? false}
                                value={String(values[f.key] ?? "")}
                                onChange={(isoDate) => setValues({ ...values, [f.key]: isoDate })}
                              />
                            ) : (
                              <Input
                                id={f.key}
                                type={
                                  f.mask === "pin"
                                    ? "password"
                                    : f.mask
                                      ? "text"
                                      : (f.type ?? "text")
                                }
                                inputMode={
                                  f.mask === "pin" || f.mask === "cpf"
                                    ? "numeric"
                                    : f.mask === "phone"
                                      ? "tel"
                                      : undefined
                                }
                                maxLength={f.mask === "pin" ? 6 : undefined}
                                minLength={f.type === "password" ? 6 : undefined}
                                autoComplete={
                                  f.mask === "pin"
                                    ? "off"
                                    : f.type === "password"
                                      ? "new-password"
                                      : undefined
                                }
                                placeholder={f.placeholder}
                                required={f.required ?? false}
                                min={f.type === "number" ? 0 : undefined}
                                step={f.type === "number" ? "1" : undefined}
                                value={String(values[f.key] ?? "")}
                                onChange={(e) => {
                                  const raw = e.target.value;
                                  const next =
                                    f.mask === "cpf"
                                      ? maskCpf(raw)
                                      : f.mask === "phone"
                                        ? maskPhone(raw)
                                        : f.mask === "pin"
                                          ? raw.replace(/\D/g, "").slice(0, 6)
                                          : f.type === "number"
                                            ? Number(raw)
                                            : raw;
                                  setValues({ ...values, [f.key]: next });
                                }}
                              />
                            )}
                          </>
                        )}
                      </div>
                    ))}
                  </div>
                  {slug === "resultados" &&
                    !record &&
                    group.title === "Dados do laudo" &&
                    selectedExamCategory &&
                    (selectedExamCategory === "Clínico" ? (
                      <div className={styles.catalogChecklistBox}>
                        <div className={styles.catalogChecklistHead}>
                          <span className={styles.catalogChecklistTitle}>
                            {CLINICAL_EXAM_DEFAULT_TITLE}
                          </span>
                          <span className={styles.catalogChecklistCount}>Preço único</span>
                        </div>
                        <p className={styles.catalogChecklistEmpty}>
                          Categoria clínica com valor fixo. Ao cadastrar, o paciente entra
                          automaticamente na Fila de Atendimento.
                        </p>
                        <div className={styles.catalogTotalBar}>
                          <span>Valor único</span>
                          <strong>{money(CLINICAL_EXAM_FIXED_PRICE)}</strong>
                        </div>
                      </div>
                    ) : (
                      <div className={styles.catalogChecklistBox}>
                        <div className={styles.catalogChecklistHead}>
                          <span className={styles.catalogChecklistTitle}>
                            Exames de {selectedExamCategory} cadastrados
                          </span>
                          {selectedCatalogExamIds.length > 0 && (
                            <span className={styles.catalogChecklistCount}>
                              {selectedCatalogExamIds.length} selecionado(s)
                            </span>
                          )}
                        </div>
                        {totalCatalogExamsForCategory > 6 && (
                          <Input
                            aria-label="Buscar exame cadastrado"
                            placeholder="Buscar exame pelo nome…"
                            className="h-8 bg-white text-xs"
                            value={catalogSearch}
                            onChange={(e) => setCatalogSearch(e.target.value)}
                          />
                        )}
                        {examCatalogLoading ? (
                          <p className={styles.catalogChecklistEmpty}>
                            Carregando exames do catálogo…
                          </p>
                        ) : totalCatalogExamsForCategory === 0 ? (
                          <p className={styles.catalogChecklistEmpty}>
                            Nenhum exame de {selectedExamCategory} cadastrado no Catálogo de Exames
                            ainda. Cadastre em Financeiro → Catálogo de Exames.
                          </p>
                        ) : categoryCatalogExams.length === 0 ? (
                          <p className={styles.catalogChecklistEmpty}>
                            Nenhum exame encontrado para “{catalogSearch}”.
                          </p>
                        ) : (
                          <div className={styles.catalogChecklistGrid}>
                            {categoryCatalogExams.map((item) => {
                              const examName = String(item["name"] ?? "");
                              const checked = selectedCatalogExamIds.includes(item.id);
                              const effectiveCount = Math.max(1, selectedCatalogExamIds.length);
                              const unitPrice = effectiveCatalogPrice(
                                item,
                                examPaymentMethod,
                                effectiveCount,
                              );
                              return (
                                <label
                                  key={item.id}
                                  className={cn(
                                    styles.catalogCheckItem,
                                    checked && styles.catalogCheckItemSelected,
                                  )}
                                >
                                  <input
                                    type="checkbox"
                                    className={styles.catalogCheckInput}
                                    checked={checked}
                                    onChange={(e) => {
                                      setSelectedCatalogExamIds((prev) =>
                                        e.target.checked
                                          ? [...prev, item.id]
                                          : prev.filter((id) => id !== item.id),
                                      );
                                    }}
                                  />
                                  <span className={styles.catalogCheckLabel}>{examName}</span>
                                  <span className={styles.catalogCheckPrice}>{money(unitPrice)}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                        {selectedCatalogExamIds.length > 0 && (
                          <div className={styles.catalogTotalBar}>
                            <span>
                              {selectedCatalogExamIds.length === 1
                                ? "1 exame (valor individual)"
                                : hasExamBundleDiscount
                                  ? `${selectedCatalogExamIds.length} exames · Preço de combo/pacote aplicado`
                                  : `${selectedCatalogExamIds.length} exames selecionados`}
                            </span>
                            <strong>{money(selectedExamEstimatedTotal)}</strong>
                          </div>
                        )}
                      </div>
                    ))}
                  {slug === "financeiro" && group.title === "Vínculo" && (
                    <div className={styles.catalogChecklistBox}>
                      <div className={styles.catalogChecklistHead}>
                        <span className={styles.catalogChecklistTitle}>
                          Exames / Procedimentos *
                        </span>
                        {selectedFinanceCatalogIds.length > 0 && (
                          <span className={styles.catalogChecklistCount}>
                            {selectedFinanceCatalogIds.length} selecionado(s)
                          </span>
                        )}
                      </div>
                      <Input
                        aria-label="Buscar procedimento no catálogo"
                        placeholder="Buscar exame ou categoria…"
                        className="h-8 bg-white text-xs"
                        value={catalogSearch}
                        onChange={(e) => setCatalogSearch(e.target.value)}
                      />
                      {activeFinanceCatalog.length === 0 ? (
                        <p className={styles.catalogChecklistEmpty}>
                          Nenhum procedimento ativo encontrado.
                        </p>
                      ) : (
                        <div className={styles.catalogChecklistGrid}>
                          {activeFinanceCatalog.map((item) => {
                            const checked = selectedFinanceCatalogIds.includes(item.id);
                            const unitPrice = effectiveCatalogPrice(
                              item,
                              financePaymentMethod,
                              Math.max(1, selectedFinanceCatalogIds.length),
                            );
                            return (
                              <label
                                key={item.id}
                                className={cn(
                                  styles.catalogCheckItem,
                                  checked && styles.catalogCheckItemSelected,
                                )}
                              >
                                <input
                                  type="checkbox"
                                  className={styles.catalogCheckInput}
                                  checked={checked}
                                  onChange={(e) => {
                                    setSelectedFinanceCatalogIds((prev) =>
                                      e.target.checked
                                        ? [...prev, item.id]
                                        : prev.filter((id) => id !== item.id),
                                    );
                                  }}
                                />
                                <span className={styles.catalogCheckLabel}>
                                  {String(item["name"] ?? "")}
                                </span>
                                <span className={styles.catalogCheckPrice}>{money(unitPrice)}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  )}
                </div>
              ))}

              {slug === "resultados" && !record && (
                <div className={styles.switchBox}>
                  <div>
                    <Label htmlFor="has-report-in-hand">Já possuo o laudo em mãos</Label>
                    <p className={styles.uploadHint}>
                      {hasReportInHand ? (
                        selectedExamCategory === "Laboratorial" ? (
                          <>
                            Anexe o arquivo abaixo para salvar como <strong>Entregue</strong> e
                            liberar imediatamente no Portal do Paciente.
                          </>
                        ) : (
                          <>
                            Anexe o arquivo abaixo para salvar como <strong>Disponível</strong> e
                            liberar imediatamente no Portal do Paciente.
                          </>
                        )
                      ) : selectedExamCategory === "Laboratorial" ? (
                        <>
                          Será salvo como <strong>Em análise</strong> e aparecerá em Anexar
                          Resultados até o anexo do PDF.
                        </>
                      ) : selectedExamCategory === "Ultrassonografia" ||
                        selectedExamCategory === "Ultrassom" ? (
                        <>
                          Será salvo como <strong>Aguardando</strong> na fila. Ao confirmar o
                          atendimento, passa para <strong>Realizado</strong> em Anexar Resultados (e
                          para <strong>Disponível</strong> ao enviar o arquivo).
                        </>
                      ) : selectedExamCategory === "Clínico" ? (
                        <>
                          Será salvo como <strong>Realizado</strong>. O paciente entra
                          automaticamente na Fila de Atendimento.
                        </>
                      ) : (
                        "Selecione a categoria do exame para ver o fluxo de status."
                      )}
                    </p>
                  </div>
                  <Switch
                    id="has-report-in-hand"
                    checked={hasReportInHand}
                    onCheckedChange={(checked) => {
                      setHasReportInHand(checked);
                      if (checked) {
                        setSendToQueue(false);
                      } else {
                        setFile(null);
                        setSendToQueue(true);
                      }
                    }}
                  />
                </div>
              )}

              {slug === "resultados" && (Boolean(record) || hasReportInHand) && (
                <div className={styles.uploadZone}>
                  <div className={styles.uploadHeader}>
                    <Upload className="h-4 w-4" />
                    <Label htmlFor="exam-file">Arquivo do laudo (PDF, JPG ou PNG)</Label>
                  </div>
                  {record && Boolean(record["has_file"] || record["file_path"]) && (
                    <div className={styles.existingFileBar}>
                      <div className={styles.existingFileInfo}>
                        <FileText className="h-4 w-4 shrink-0 text-primary" />
                        <span className={styles.existingFileName}>
                          Laudo anexado{record["file_name"] ? ` · ${String(record["file_name"])}` : ""}
                        </span>
                      </div>
                      <Button
                        type="button"
                        size="xs"
                        variant="outline"
                        disabled={openingCurrentFile}
                        onClick={async () => {
                          setOpeningCurrentFile(true);
                          try {
                            const { url } = await getExamFileUrl(record.id, false);
                            const opened = window.open(url, "_blank", "noopener,noreferrer");
                            if (!opened) window.location.assign(url);
                          } catch (e) {
                            toast.error(
                              e instanceof Error ? e.message : "Não foi possível abrir o laudo.",
                            );
                          } finally {
                            setOpeningCurrentFile(false);
                          }
                        }}
                      >
                        {openingCurrentFile ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                        Visualizar atual
                      </Button>
                    </div>
                  )}
                  <Input
                    id="exam-file"
                    type="file"
                    accept="application/pdf,image/jpeg,image/png"
                    className={styles.uploadInput}
                    onChange={(e) => {
                      const picked = e.target.files?.[0] ?? null;
                      setFile(picked);
                      if (!record && picked) {
                        setSendToQueue(false);
                      }
                    }}
                    required={!record && hasReportInHand}
                  />
                  <p className={styles.uploadHint}>
                    {record && Boolean(record["has_file"] || record["file_path"])
                      ? "Selecione um novo arquivo acima apenas se desejar substituir o laudo atual."
                      : "Máximo 20 MB · Armazenamento privado com acesso restrito ao paciente e equipe."}
                  </p>
                </div>
              )}

              {slug === "resultados" && !record && (
                <div className={styles.queueCard}>
                  <div className={styles.queueSwitchRow}>
                    <div className={styles.queueSwitchInfo}>
                      <Label htmlFor="send-to-queue">
                        Enviar automaticamente para a Fila de Atendimento
                      </Label>
                      <p className={styles.uploadHint}>
                        {sendToQueue
                          ? "O paciente entrará em Aguardando na Fila de Atendimento sem precisar cadastrar novamente."
                          : "O exame será registrado apenas em Exames e Laudos, sem abrir chamada na fila."}
                      </p>
                    </div>
                    <Switch
                      id="send-to-queue"
                      checked={sendToQueue}
                      onCheckedChange={setSendToQueue}
                    />
                  </div>
                  {sendToQueue && (
                    <div className={styles.queuePriorityRow}>
                      <Label htmlFor="queue-priority" className={styles.queuePriorityLabel}>
                        Prioridade na Fila
                      </Label>
                      <Select
                        value={queuePriority}
                        onValueChange={(v) => setQueuePriority(v as QueuePriority)}
                      >
                        <SelectTrigger id="queue-priority" className={styles.queuePrioritySelect}>
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="normal">Normal</SelectItem>
                          <SelectItem value="prioritario">Prioritário</SelectItem>
                          <SelectItem value="urgente">Urgente</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                </div>
              )}

              {slug === "resultados" && !record && (
                <div className={styles.queueCard}>
                  <div className={styles.queueSwitchRow}>
                    <div className={styles.queueSwitchInfo}>
                      <Label htmlFor="register-in-cash">
                        Lançar automaticamente no caixa do dia
                      </Label>
                      <p className={styles.uploadHint}>
                        {registerInCash
                          ? "Registra o recebimento automaticamente no Financeiro usando os valores oficiais do catálogo."
                          : "Use apenas para retorno, cortesia ou exame já lançado manualmente no financeiro."}
                      </p>
                    </div>
                    <Switch
                      id="register-in-cash"
                      checked={registerInCash}
                      onCheckedChange={setRegisterInCash}
                    />
                  </div>
                  {registerInCash && (
                    <>
                      <div className={styles.queuePriorityRow}>
                        <Label htmlFor="exam-payment-method" className={styles.queuePriorityLabel}>
                          Forma de pagamento
                        </Label>
                        <Select
                          value={examPaymentMethod}
                          onValueChange={(v) => setExamPaymentMethod(v as "Dinheiro" | "Cartão")}
                        >
                          <SelectTrigger
                            id="exam-payment-method"
                            className={styles.queuePrioritySelect}
                          >
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Dinheiro">Dinheiro ou PIX</SelectItem>
                            <SelectItem value="Cartão">Cartão</SelectItem>
                          </SelectContent>
                        </Select>
                      </div>
                      {(selectedExamCategory === "Clínico" || selectedExamCatalogRows.length > 0) && (
                        <div className={styles.catalogTotalBar}>
                          <span>
                            {selectedExamCategory === "Clínico" &&
                            selectedExamCatalogRows.length === 0
                              ? `Preço único · ${examPaymentMethod === "Dinheiro" ? "Dinheiro ou PIX" : "Cartão"}`
                              : hasExamBundleDiscount
                                ? `${selectedExamCatalogRows.length} exames · Preço de combo/pacote · ${examPaymentMethod === "Dinheiro" ? "Dinheiro ou PIX" : "Cartão"}`
                                : `${selectedExamCatalogRows.length} ${selectedExamCatalogRows.length === 1 ? "exame" : "exames"} · ${examPaymentMethod === "Dinheiro" ? "Dinheiro ou PIX" : "Cartão"}`}
                          </span>
                          <strong>{money(selectedExamEstimatedTotal)}</strong>
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {slug === "financeiro" && selectedFinanceProcedures.length > 0 && (
                <div className={styles.summaryBox}>
                  <div className={styles.summaryTop}>
                    <span>
                      {selectedFinanceProcedures.length === 1
                        ? `${String(selectedFinanceProcedures[0]!["financial_category"])} · 1 exame (maior valor)`
                        : `${selectedFinanceProcedures.length} exames (menor valor p/ 2+ exames)`}{" "}
                      · {financePaymentMethod === "Dinheiro" ? "Dinheiro ou PIX" : financePaymentMethod}
                    </span>
                    <span className={styles.summaryTag}>Preço automático</span>
                  </div>
                  <strong className={styles.summaryPrice}>{money(selectedFinanceTotal)}</strong>
                </div>
              )}

              {slug === "caixa" && (
                <div className={styles.cashBox}>
                  <div className={styles.cashRow}>
                    <span>Dinheiro ou PIX no sistema</span>
                    <div>
                      <strong>{money(cash.cash)}</strong>
                      <span className={cashDiffCash === 0 ? styles.cashDiffOk : styles.cashDiffError}>
                        ({cashDiffCash >= 0 ? "+" : ""}
                        {money(cashDiffCash)})
                      </span>
                    </div>
                  </div>
                  <div className={styles.cashRow}>
                    <span>Cartão no sistema</span>
                    <div>
                      <strong>{money(cash.card)}</strong>
                      <span className={cashDiffCard === 0 ? styles.cashDiffOk : styles.cashDiffError}>
                        ({cashDiffCard >= 0 ? "+" : ""}
                        {money(cashDiffCard)})
                      </span>
                    </div>
                  </div>
                  <p className={styles.cashNote}>
                    Responsável: <strong>{data.name}</strong>. Após fechar, não será possível lançar
                    novos recebimentos nesta data.
                  </p>
                </div>
              )}

              {slug === "pacientes" && !record && (
                <div className={styles.hintBox}>
                  <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
                  <span>
                    O acesso ao Portal do Paciente é gerado automaticamente com usuário{" "}
                    <strong>primeiro.último</strong> nome e senha aleatória ao salvar.
                  </span>
                </div>
              )}

              {(slug === "medicos" || slug === "funcionarios") && !record && (
                <div className={styles.hintBox}>
                  <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
                  <span>
                    O cadastro é concluído imediatamente: após salvar, o profissional já pode entrar
                    com e-mail e senha ou clicando em <strong>Continuar com Google</strong> com o
                    e-mail informado.
                  </span>
                </div>
              )}

              {slug === "folgas" && ultrasoundBlocked && (
                <div role="alert" className={styles.alertBox}>
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <strong className={styles.alertTitle}>Folga bloqueada nesta data</strong>
                    <p className={styles.alertText}>
                      Não é possível liberar folga neste dia pois há Ultrassom agendado e apenas 1
                      funcionária escalada.
                    </p>
                  </div>
                </div>
              )}

              {slug === "folgas" && !ultrasoundBlocked && (
                <div className={styles.hintBox}>
                  <ShieldCheck className="h-4 w-4 shrink-0 text-primary" />
                  <span>
                    {dayOffCoverage?.ultrasound
                      ? `Dia de Ultrassom com ${dayOffCoverage.remaining} funcionárias escaladas · cobertura garantida.`
                      : "Cobertura verificada. A aprovação final será confirmada pela gerência."}
                  </span>
                </div>
              )}

              {slug === "usuarios" && lastAdminBlocked && (
                <div role="alert" className={styles.alertBox}>
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <div>
                    <strong className={styles.alertTitle}>
                      Alteração bloqueada: único Administrador
                    </strong>
                    <p className={styles.alertText}>
                      O único Administrador do sistema não pode ter seu perfil alterado. Promova
                      outro usuário a Administrador primeiro (mínimo de 2 Administradores).
                    </p>
                  </div>
                </div>
              )}
            </div>

            <div className={styles.formFooter}>
              <Button type="button" variant="outline" onClick={onClose} disabled={mutation.isPending}>
                Cancelar
              </Button>
              <Button
                type="submit"
                disabled={
                  mutation.isPending ||
                  ultrasoundBlocked ||
                  lastAdminBlocked ||
                  (slug === "caixa" && !data.demo && (cashMetrics.isPending || cashMetrics.isError))
                }
              >
                {mutation.isPending ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Salvando…
                  </>
                ) : (
                  <>
                    <Save className="h-4 w-4" />
                    {slug === "caixa" ? "Fechar caixa" : "Salvar registro"}
                  </>
                )}
              </Button>
            </div>
          </form>
  );

  return (
    <>
      {useModalDialog ? (
        <Dialog open={Boolean(slug)} onOpenChange={(v) => !v && onClose()}>
          <DialogContent className={styles.modalContent}>
            <DialogHeader className={styles.modalHeader}>
              <DialogTitle>{sheetTitle}</DialogTitle>
              <DialogDescription>Preencha os campos obrigatórios (*) para concluir.</DialogDescription>
            </DialogHeader>
            {formElement}
          </DialogContent>
        </Dialog>
      ) : (
        <Sheet open={Boolean(slug)} onOpenChange={(v) => !v && onClose()}>
          <SheetContent className={styles.sheetContent}>
            <SheetHeader className={styles.sheetHeader}>
              <SheetTitle>{sheetTitle}</SheetTitle>
              <SheetDescription>Preencha os campos obrigatórios (*) para concluir.</SheetDescription>
            </SheetHeader>
            {formElement}
          </SheetContent>
        </Sheet>
      )}

      {/* Critical Confirmation Dialog for Cash Closing */}
      <ConfirmDialog
        open={confirmCashClose}
        onOpenChange={setConfirmCashClose}
        title="Confirmar fechamento de caixa?"
        description={`Você está encerrando o caixa de ${formatDateBr(values["closing_date"])} com ${money(values["declared_cash"])} em dinheiro e ${money(values["declared_card"])} em cartão. Esta ação bloqueia novos lançamentos nesta data.`}
        confirmLabel="Confirmar fechamento"
        loading={mutation.isPending}
        onConfirm={() => mutation.mutate()}
      />
    </>
  );
}

function ReferenceSelect({
  field,
  value,
  onChange,
}: {
  field: Field;
  value: string;
  onChange: (v: string) => void;
}) {
  const data = useClinic();
  const query = useQueryClient();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, 350);
  const [page, setPage] = useState(1);

  const useSharedLookup = debouncedSearch.trim() === "" && page === 1 && Boolean(field.ref);

  const sharedLookup = useQuery({
    ...lookupTableQuery(field.ref!),
    enabled: !data.demo && useSharedLookup,
  });

  const isStaticRef =
    field.ref === "doctors" || field.ref === "exam_catalog" || field.ref === "doctor_schedules";

  const result = useQuery({
    queryKey: ["reference", field.ref, debouncedSearch, page],
    enabled: !data.demo && !useSharedLookup,
    ...(isStaticRef ? { staleTime: STATIC_CATALOG_STALE_TIME } : {}),
    queryFn: () =>
      getModuleRecords({
        table: field.ref!,
        q: debouncedSearch,
        page,
        date: "",
        month: "",
        status: "",
        category: "",
        payment: "",
        employee: "",
        size: 25,
      }),
  });

  const isLoading = useSharedLookup ? sharedLookup.isPending : result.isPending;
  const isError = useSharedLookup ? sharedLookup.isError : result.isError;

  const candidates = data.demo
    ? data.rows[field.ref!].filter((r) =>
        String(r["full_name"] ?? r["name"] ?? "")
          .toLowerCase()
          .includes(search.toLowerCase()),
      )
    : useSharedLookup
      ? (sharedLookup.data ?? [])
      : (result.data?.rows ?? []);

  const selected = data.rows[field.ref!].find((r) => r.id === value);
  const rows =
    selected && !candidates.some((r) => r.id === selected.id)
      ? [selected, ...candidates]
      : candidates;

  return (
    <Select
      value={value}
      onValueChange={(next) => {
        const picked = rows.find((row) => row.id === next);
        if (picked && field.ref) {
          const table = field.ref;
          query.setQueryData<ClinicData>(["clinic"], (old) =>
            old
              ? {
                  ...old,
                  rows: {
                    ...old.rows,
                    [table]: old.rows[table].some((row) => row.id === picked.id)
                      ? old.rows[table].map((row) => (row.id === picked.id ? picked : row))
                      : [picked, ...old.rows[table]],
                  },
                }
              : old,
          );
        }
        onChange(next);
      }}
      required={field.required ?? false}
    >
      <SelectTrigger id={field.key}>
        <SelectValue placeholder="Selecione" />
      </SelectTrigger>
      <SelectContent>
        <div className={styles.refSearch}>
          <Input
            aria-label={`Buscar ${field.label}`}
            placeholder="Buscar por nome…"
            className="h-8 text-xs"
            value={search}
            onKeyDown={(e) => e.stopPropagation()}
            onChange={(e) => {
              setSearch(e.target.value);
              setPage(1);
            }}
          />
        </div>
        {rows
          .filter(
            (r) =>
              !(field.ref === "employees" && data.role !== "admin") ||
              String(r["user_id"] ?? r["profile_id"] ?? "") === data.userId,
          )
          .filter((r) => !["exam_catalog", "doctors"].includes(field.ref ?? "") || r["active"] !== false)
          .map((r) => (
            <SelectItem key={r.id} value={r.id}>
              {String(r["full_name"] ?? r["name"] ?? r["email"] ?? r.id)}
            </SelectItem>
          ))}
        {!data.demo && isLoading && <p className={styles.refNote}>Carregando opções…</p>}
        {!data.demo && !isLoading && !isError && rows.length === 0 && (
          <p className={styles.refNote}>Nenhuma opção encontrada.</p>
        )}
        {!data.demo && isError && (
          <p role="alert" className={styles.refError}>
            Não foi possível carregar as opções.
          </p>
        )}
        {!field.required && <SelectItem value="none">Sem vínculo</SelectItem>}
        {!data.demo && (result.data?.count ?? 0) > 25 && (
          <div className={styles.refPages}>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Anterior
            </Button>
            <span>Pág. {page}</span>
            <Button
              type="button"
              size="xs"
              variant="outline"
              disabled={page * 25 >= (result.data?.count ?? 0)}
              onClick={() => setPage(page + 1)}
            >
              Próxima
            </Button>
          </div>
        )}
      </SelectContent>
    </Select>
  );
}
