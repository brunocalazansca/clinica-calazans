import { useState, useEffect } from "react";
import { useMutation, useQueryClient, useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Save, ShieldCheck, Upload } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { useClinic } from "./layout";
import {
  modules,
  money,
  today,
  totals,
  overtime,
  type Row,
  type Table,
  type ClinicData,
} from "@/lib/clinic";
import { saveClinicRecord, punchClock, getModuleRecords } from "@/lib/clinic.functions";
import { supabase } from "@/integrations/supabase/client";
type Field = {
  key: string;
  label: string;
  type?: string;
  options?: string[];
  ref?: Table;
  required?: boolean;
};
const patient: Field = { key: "patient_id", label: "Paciente", ref: "patients", required: true };
const doctor: Field = { key: "doctor_id", label: "Médico", ref: "doctors", required: true };
const employee: Field = {
  key: "employee_id",
  label: "Funcionário",
  ref: "employees",
  required: true,
};
export const fieldMap: Record<string, Field[]> = {
  pacientes: [
    { key: "full_name", label: "Nome completo", required: true },
    { key: "cpf", label: "CPF", required: true },
    { key: "birth_date", label: "Data de nascimento", type: "date" },
    { key: "phone", label: "Telefone / WhatsApp" },
    { key: "email", label: "E-mail", type: "email" },
    { key: "profile_id", label: "Conta do paciente (opcional)", ref: "profiles" },
  ],
  medicos: [
    { key: "full_name", label: "Nome completo", required: true },
    { key: "crm", label: "CRM", required: true },
    { key: "specialty", label: "Especialidade", required: true },
    { key: "profile_id", label: "Conta do médico (opcional)", ref: "profiles" },
    { key: "active", label: "Médico ativo", type: "switch" },
  ],
  agenda: [
    patient,
    doctor,
    { key: "scheduled_date", label: "Data do atendimento", type: "date", required: true },
    { key: "scheduled_time", label: "Horário", type: "time", required: true },
    {
      key: "exam_or_consult_type",
      label: "Tipo de atendimento",
      options: ["Consulta", "Ultrassom", "Endoscopia", "Colonoscopia"],
    },
    {
      key: "status",
      label: "Status",
      options: ["Solicitado", "Confirmado", "Em atendimento", "Concluído", "Cancelado"],
    },
    { key: "notes", label: "Observações", type: "textarea" },
  ],
  resultados: [
    patient,
    doctor,
    { key: "title", label: "Nome do exame", required: true },
    {
      key: "category",
      label: "Categoria",
      options: ["Laboratorial", "Ultrassom", "Endoscopia", "Colonoscopia"],
    },
    { key: "exam_date", label: "Data do exame", type: "date", required: true },
    { key: "status", label: "Status", options: ["Em análise", "Disponível", "Entregue"] },
    { key: "notes", label: "Observações", type: "textarea" },
  ],
  procedimentos: [
    { key: "name", label: "Nome do procedimento", required: true },
    {
      key: "financial_category",
      label: "Categoria financeira",
      options: ["Laboratorial", "Clínico", "Imagem"],
    },
    { key: "price_cash", label: "Valor no dinheiro (R$)", type: "number", required: true },
    { key: "price_card", label: "Valor no cartão (R$)", type: "number", required: true },
    { key: "active", label: "Procedimento ativo", type: "switch" },
  ],
  financeiro: [
    patient,
    { key: "exam_catalog_id", label: "Procedimento", ref: "exam_catalog", required: true },
    { key: "payment_method", label: "Forma de pagamento", options: ["Dinheiro", "Cartão"] },
    { key: "transaction_date", label: "Data do recebimento", type: "date", required: true },
    { key: "notes", label: "Observações", type: "textarea" },
  ],
  caixa: [
    { key: "closing_date", label: "Data do fechamento", type: "date", required: true },
    {
      key: "declared_cash",
      label: "Valor conferido em dinheiro (R$)",
      type: "number",
      required: true,
    },
    {
      key: "declared_card",
      label: "Valor conferido em cartão (R$)",
      type: "number",
      required: true,
    },
    { key: "notes", label: "Observações", type: "textarea" },
  ],
  funcionarios: [
    { key: "full_name", label: "Nome completo", required: true },
    { key: "cpf", label: "CPF", required: true },
    { key: "email", label: "E-mail", type: "email" },
    { key: "profile_id", label: "Conta do funcionário", ref: "profiles", required: true },
    { key: "job_title", label: "Cargo", required: true },
    { key: "base_salary", label: "Salário base (R$)", type: "number", required: true },
    { key: "hire_date", label: "Data de admissão", type: "date", required: true },
    { key: "expected_lunch_out", label: "Saída padrão para almoço", type: "time", required: true },
    {
      key: "expected_clock_out",
      label: "Saída padrão do expediente",
      type: "time",
      required: true,
    },
    { key: "active", label: "Funcionário ativo", type: "switch" },
  ],
  folgas: [
    employee,
    { key: "off_date", label: "Data da folga", type: "date", required: true },
    { key: "deduct_from_overtime", label: "Descontar 8h do banco de horas", type: "switch" },
    { key: "notes", label: "Motivo / observações", type: "textarea" },
  ],
  vales: [
    employee,
    { key: "amount", label: "Valor solicitado (R$)", type: "number", required: true },
    { key: "request_date", label: "Data da solicitação", type: "date", required: true },
    { key: "reason", label: "Motivo", type: "textarea", required: true },
  ],
  horarios: [
    doctor,
    { key: "specific_date", label: "Data específica (opcional)", type: "date" },
    {
      key: "day_of_week",
      label: "Dia da semana (recorrente)",
      options: ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"],
    },
    { key: "start_time", label: "Início", type: "time", required: true },
    { key: "end_time", label: "Fim", type: "time", required: true },
    {
      key: "service_type",
      label: "Atendimento",
      options: ["Consulta", "Ultrassom", "Endoscopia", "Colonoscopia"],
    },
    { key: "slot_duration_minutes", label: "Duração em minutos", type: "number", required: true },
    { key: "has_ultrasound", label: "Atendimento de ultrassom", type: "switch" },
    { key: "active", label: "Horário ativo", type: "switch" },
  ],
  usuarios: [
    { key: "user_id", label: "Usuário", ref: "profiles", required: true },
    { key: "role", label: "Permissão", options: ["admin", "recepcao", "medico", "paciente"] },
  ],
  ponto: [
    employee,
    { key: "entry_date", label: "Data do ponto", type: "date", required: true },
    { key: "clock_in", label: "Entrada", type: "time" },
    { key: "lunch_out", label: "Saída almoço", type: "time" },
    { key: "lunch_in", label: "Retorno almoço", type: "time" },
    { key: "clock_out", label: "Saída final", type: "time" },
    { key: "notes", label: "Justificativa do ajuste", type: "textarea", required: true },
  ],
};
export function RecordForm({
  slug,
  onClose,
  record,
}: {
  slug: string | null;
  onClose: () => void;
  record?: Row;
}) {
  const data = useClinic(),
    query = useQueryClient(),
    save = useServerFn(saveClinicRecord),
    punch = useServerFn(punchClock);
  const [values, setValues] = useState<Record<string, string | number | boolean | null>>({}),
    [file, setFile] = useState<File | null>(null);
  const fields = (fieldMap[slug ?? ""] ?? []).filter(
    (f) => !(slug === "agenda" && data.role === "paciente" && f.key === "status"),
  );
  useEffect(() => {
    const defaults: Record<string, string | number | boolean | null> = {
      status: slug === "agenda" ? "Solicitado" : slug === "resultados" ? "Em análise" : "Pendente",
      payment_method: "Dinheiro",
      financial_category: "Laboratorial",
      category: "Laboratorial",
      exam_or_consult_type: "Consulta",
      active: true,
      expected_lunch_out: "12:00",
      expected_clock_out: "18:00",
      job_title: "Recepcionista",
      department: "Recepção",
      daily_hours_target: 8,
      slot_duration_minutes: 30,
      service_type: "Consulta",
      has_ultrasound: false,
      deduct_from_overtime: false,
    };
    fields.forEach((f) => {
      if (f.type === "date" && !["birth_date", "specific_date"].includes(f.key))
        defaults[f.key] = today();
      if (f.options && defaults[f.key] === undefined && f.key !== "day_of_week")
        defaults[f.key] = f.options[0] ?? "";
    });
    setValues({
      ...defaults,
      ...record,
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
  }, [slug, record]);
  const mutation = useMutation({
    mutationFn: async () => {
      const module = modules.find((m) => m.slug === slug);
      if (!module) throw new Error("Módulo não encontrado.");
      const payload = Object.fromEntries(
        fields.map((f) => [
          f.key,
          values[f.key] === "" || values[f.key] === "none" ? null : (values[f.key] ?? null),
        ]),
      );
      if (slug === "financeiro") {
        payload["amount"] = 0;
        payload["financial_category"] = "Laboratorial";
      }
      if (slug === "agenda" && data.role === "paciente") payload["status"] = "Solicitado";
      if (slug === "horarios") {
        if (payload["day_of_week"] !== null)
          payload["day_of_week"] = [
            "Domingo",
            "Segunda",
            "Terça",
            "Quarta",
            "Quinta",
            "Sexta",
            "Sábado",
          ].indexOf(String(payload["day_of_week"]));
        if (!payload["specific_date"] && payload["day_of_week"] === null)
          throw new Error("Escolha uma data ou um dia da semana.");
      }
      if (slug === "funcionarios") {
        payload["department"] = "Recepção";
        payload["daily_hours_target"] = 8;
      }
      if (
        file &&
        (file.size > 20 * 1024 * 1024 ||
          !["application/pdf", "image/jpeg", "image/png"].includes(file.type))
      )
        throw new Error("Use PDF, JPG ou PNG de até 20 MB.");
      if (slug === "resultados" && !record && !file)
        throw new Error("Selecione o arquivo do laudo.");
      if (data.demo) {
        const row = { ...payload, id: record?.id ?? crypto.randomUUID() } as Row;
        if (slug === "caixa") {
          if (data.rows.cash_closings.some((c) => c["closing_date"] === payload["closing_date"]))
            throw new Error("Caixa já fechado para esta data.");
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
          )
            throw new Error("Caixa já fechado para esta data.");
          const c = data.rows.exam_catalog.find((c) => c.id === values["exam_catalog_id"]);
          row["amount"] = Number(
            c?.[values["payment_method"] === "Dinheiro" ? "price_cash" : "price_card"] ?? 0,
          );
          row["financial_category"] = c?.["financial_category"] ?? "Laboratorial";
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
                },
              }
            : old,
        );
        return;
      }
      let path: string | undefined;
      if (slug === "resultados" && file) {
        path = `${String(values["patient_id"])}/${crypto.randomUUID()}.${file.name.split(".").pop()}`;
        const { error } = await supabase.storage.from("exam-results").upload(path, file);
        if (error)
          throw new Error(
            "Não foi possível enviar o laudo. Confira o formato e o tamanho (até 20 MB).",
          );
        payload["file_path"] = path;
      }
      try {
        await save({
          data: { table: module.table, values: payload, ...(record ? { id: record.id } : {}) },
        });
      } catch (e) {
        if (path) await supabase.storage.from("exam-results").remove([path]);
        throw e;
      }
    },
    onSuccess: () => {
      if (!data.demo) {
        for (const key of ["clinic", "records", "metrics", "coverage", "slots"])
          void query.invalidateQueries({ queryKey: [key] });
      }
      toast.success(
        data.demo
          ? "Simulação concluída. Os dados não serão salvos."
          : "Registro salvo com sucesso.",
      );
      onClose();
    },
    onError: (e) => toast.error(e.message),
  });
  const procedure = data.rows.exam_catalog.find((c) => c.id === values["exam_catalog_id"]);
  const cashMetrics = useQuery({
    queryKey: ["metrics", "cash-form", values["closing_date"]],
    enabled: slug === "caixa" && !data.demo && Boolean(values["closing_date"]),
    queryFn: async () => {
      const { data: r, error } = await supabase.rpc("clinic_metrics", {
        day: String(values["closing_date"]),
      });
      if (error) throw new Error("Não foi possível conferir os valores.");
      return r as unknown as { finance: Row[] };
    },
  });
  const cash = totals(
    (data.demo ? data.rows.financial_transactions : (cashMetrics.data?.finance ?? [])).filter(
      (r) => r["transaction_date"] === values["closing_date"],
    ),
  );
  return (
    <Dialog open={Boolean(slug)} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="clinic-dialog">
        <DialogHeader>
          <DialogTitle>
            {slug === "punch"
              ? "Registrar meu ponto"
              : record
                ? "Editar registro"
                : (modules.find((m) => m.slug === slug)?.action ?? "Novo registro")}
          </DialogTitle>
          <DialogDescription>
            {data.demo
              ? "Demonstração com dados fictícios. Nada será salvo permanentemente."
              : "As informações serão salvas com segurança na sua clínica."}
          </DialogDescription>
        </DialogHeader>
        {slug === "punch" ? (
          <div className="punch-dialog">
            <ClockDisplay />
            {(["clock_in", "lunch_out", "lunch_in", "clock_out"] as const).map((kind, i) => (
              <Button
                key={kind}
                variant="outline"
                onClick={async () => {
                  if (data.demo) {
                    toast.success("Marcação simulada. Entre para registrar seu ponto real.");
                    return;
                  }
                  try {
                    await punch({ data: kind });
                    void query.invalidateQueries({ queryKey: ["clinic"] });
                    toast.success("Ponto registrado.");
                  } catch (e) {
                    toast.error(e instanceof Error ? e.message : "Não foi possível registrar.");
                  }
                }}
              >
                {["Entrada", "Saída almoço", "Retorno almoço", "Saída final"][i]}
              </Button>
            ))}
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              mutation.mutate();
            }}
            className="record-form"
          >
            <div className="form-grid">
              {fields.map((f) => (
                <div
                  className={`form-field ${f.type === "textarea" ? "full-width" : ""}`}
                  key={f.key}
                >
                  <Label htmlFor={f.key}>
                    {f.label}
                    {f.required ? " *" : ""}
                  </Label>
                  {f.type === "switch" ? (
                    <Switch
                      id={f.key}
                      checked={Boolean(values[f.key])}
                      onCheckedChange={(v) => setValues({ ...values, [f.key]: v })}
                    />
                  ) : f.ref ? (
                    <ReferenceSelect
                      field={f}
                      value={String(values[f.key] ?? "")}
                      onChange={(v) => setValues({ ...values, [f.key]: v })}
                    />
                  ) : f.options ? (
                    <Select
                      value={String(values[f.key] ?? "")}
                      onValueChange={(v) => setValues({ ...values, [f.key]: v })}
                      required={f.required ?? false}
                    >
                      <SelectTrigger id={f.key}>
                        <SelectValue placeholder="Selecione" />
                      </SelectTrigger>
                      <SelectContent>
                        {f.options?.map((o) => (
                          <SelectItem key={o} value={o}>
                            {o}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  ) : f.type === "textarea" ? (
                    <Textarea
                      id={f.key}
                      value={String(values[f.key] ?? "")}
                      required={f.required ?? false}
                      onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
                    />
                  ) : (
                    <Input
                      id={f.key}
                      type={f.type ?? "text"}
                      required={f.required ?? false}
                      min={f.type === "number" ? 0 : undefined}
                      step={f.type === "number" ? "0.01" : undefined}
                      value={String(values[f.key] ?? "")}
                      onChange={(e) =>
                        setValues({
                          ...values,
                          [f.key]: f.type === "number" ? Number(e.target.value) : e.target.value,
                        })
                      }
                    />
                  )}
                </div>
              ))}
            </div>
            {slug === "resultados" && (
              <div className="upload-zone">
                <Upload size={24} />
                <Label htmlFor="exam-file">Arquivo do laudo · PDF, JPG ou PNG</Label>
                <Input
                  id="exam-file"
                  type="file"
                  accept="application/pdf,image/jpeg,image/png"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                  required={!record}
                />
                <small>Até 20 MB · Acesso privado, somente para usuários autorizados</small>
              </div>
            )}
            {slug === "financeiro" && procedure && (
              <div className="form-summary">
                <span>
                  {procedure["financial_category"]} · {values["payment_method"]}
                </span>
                <strong>
                  {money(
                    procedure[
                      values["payment_method"] === "Dinheiro" ? "price_cash" : "price_card"
                    ],
                  )}
                </strong>
                <small>O valor é preenchido automaticamente pela tabela de preços.</small>
              </div>
            )}
            {slug === "caixa" && (
              <div className="form-summary">
                <p>
                  Dinheiro no sistema: <strong>{money(cash.cash)}</strong> · Diferença:{" "}
                  {money(Number(values["declared_cash"] ?? 0) - cash.cash)}
                </p>
                <p>
                  Cartão no sistema: <strong>{money(cash.card)}</strong> · Diferença:{" "}
                  {money(Number(values["declared_card"] ?? 0) - cash.card)}
                </p>
                <small>Responsável: {data.name}. O fechamento não poderá ser editado.</small>
              </div>
            )}
            {slug === "folgas" && (
              <p className="form-hint">
                <ShieldCheck size={17} />
                Dias com ultrassom precisam de pelo menos uma funcionária em atendimento. A
                cobertura será validada na aprovação.
              </p>
            )}
            <div className="form-footer">
              <Button type="button" variant="outline" onClick={onClose}>
                Cancelar
              </Button>
              <Button
                disabled={
                  mutation.isPending ||
                  (slug === "caixa" && !data.demo && (cashMetrics.isPending || cashMetrics.isError))
                }
                type="submit"
              >
                <Save size={15} />
                {mutation.isPending
                  ? "Salvando..."
                  : data.demo
                    ? "Simular cadastro"
                    : "Salvar registro"}
              </Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
export function ClockDisplay() {
  const [time, setTime] = useState("");
  useEffect(() => {
    const update = () =>
      setTime(new Date().toLocaleTimeString("pt-BR", { timeZone: "America/Sao_Paulo" }));
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, []);
  return (
    <div className="clock-display">
      <strong>{time || "—"}</strong>
      <small>
        {new Date().toLocaleDateString("pt-BR", { weekday: "long", day: "numeric", month: "long" })}{" "}
        · Brasília
      </small>
    </div>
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
  const data = useClinic(),
    fetch = useServerFn(getModuleRecords),
    query = useQueryClient();
  const [search, setSearch] = useState(""),
    [page, setPage] = useState(1);
  const result = useQuery({
    queryKey: ["reference", field.ref, search, page],
    enabled: !data.demo,
    queryFn: () =>
      fetch({
        data: {
          table: field.ref!,
          q: search,
          page,
          date: "",
          month: "",
          status: "",
          category: "",
          payment: "",
          employee: "",
          size: 25,
        },
      }),
  });
  const candidates = data.demo
    ? data.rows[field.ref!].filter((r) =>
        String(r["full_name"] ?? r["name"] ?? "")
          .toLowerCase()
          .includes(search.toLowerCase()),
      )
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
                      ? old.rows[table].map((row) => row.id === picked.id ? picked : row)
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
        <div className="reference-search">
          <Input
            aria-label={`Buscar ${field.label}`}
            placeholder="Buscar por nome…"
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
              r["profile_id"] === data.userId,
          )
          .filter((r) => !["exam_catalog", "doctors"].includes(field.ref ?? "") || r["active"])
          .map((r) => (
            <SelectItem key={r.id} value={r.id}>
              {String(r["full_name"] ?? r["name"] ?? r["email"] ?? r.id)}
            </SelectItem>
          ))}
        {!data.demo && result.isPending && <p className="reference-note">Carregando opções…</p>}
        {!data.demo && result.isError && (
          <p role="alert" className="reference-note">
            Não foi possível carregar as opções.
          </p>
        )}
        {!field.required && <SelectItem value="none">Sem vínculo</SelectItem>}
        {!data.demo && (result.data?.count ?? 0) > 25 && (
          <div className="reference-pages">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={page === 1}
              onClick={() => setPage(page - 1)}
            >
              Anterior
            </Button>
            <span>Página {page}</span>
            <Button
              type="button"
              size="sm"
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
