export type Row = { id: string; [key: string]: string | number | boolean | null };
export const tables = [
  "patients",
  "employees",
  "doctors",
  "doctor_schedules",
  "appointments",
  "exam_results",
  "exam_catalog",
  "financial_transactions",
  "cash_closings",
  "time_entries",
  "employee_days_off",
  "salary_advances",
  "profiles",
  "user_roles",
] as const;
export type Table = (typeof tables)[number];
export type ClinicData = {
  demo: boolean;
  role: string;
  name: string;
  userId: string;
  rows: Record<Table, Row[]>;
  metrics?: {
    finance: Row[];
    balances: Row[];
    advances: Row[];
    dashboard?: Record<string, number>;
    coverage?: { day: string; ultrasound: boolean; remaining: number; available: boolean };
  };
};
export const money = (v: unknown) =>
  new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v) || 0);
export const today = () =>
  new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
export const initials = (name: unknown) =>
  String(name ?? "")
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((v) => v[0])
    .join("")
    .toUpperCase();
export const minutes = (v: string | null | undefined) => {
  if (!v) return 0;
  const [h, m] = v.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
};
export function overtime(
  lunch: string | null,
  end: string | null,
  expectedLunch = "12:00",
  expectedEnd = "18:00",
) {
  return (
    (lunch ? Math.max(0, minutes(lunch) - minutes(expectedLunch)) : 0) +
    (end ? Math.max(0, minutes(end) - minutes(expectedEnd)) : 0)
  );
}
export const hours = (v: number) =>
  `${Math.floor(v / 60)}h ${String(Math.abs(v % 60)).padStart(2, "0")}min`;
export const coverageAllowed = (ultrasound: boolean, active: number, absent: number) =>
  !ultrasound || active - absent >= 1;
export function totals(rows: Row[]) {
  return {
    cash: rows
      .filter((r) => r["payment_method"] === "Dinheiro")
      .reduce((n, r) => n + Number(r["amount"]), 0),
    card: rows
      .filter((r) => r["payment_method"] === "Cartão")
      .reduce((n, r) => n + Number(r["amount"]), 0),
    all: rows.reduce((n, r) => n + Number(r["amount"]), 0),
  };
}
export const modules = [
  {
    slug: "agenda",
    label: "Agenda médica",
    table: "appointments",
    description: "Organize os atendimentos e cuide de cada horário.",
    action: "Novo agendamento",
  },
  {
    slug: "pacientes",
    label: "Pacientes",
    table: "patients",
    description: "Informações e histórico de quem confia na sua clínica.",
    action: "Novo paciente",
  },
  {
    slug: "resultados",
    label: "Resultados de exames",
    table: "exam_results",
    description: "Gerencie, libere e entregue laudos com segurança.",
    action: "Enviar resultado",
  },
  {
    slug: "medicos",
    label: "Médicos",
    table: "doctors",
    description: "Especialistas que fazem parte do seu cuidado.",
    action: "Novo médico",
  },
  {
    slug: "financeiro",
    label: "Financeiro",
    table: "financial_transactions",
    description: "Acompanhe os recebimentos e a saúde financeira da clínica.",
    action: "Novo recebimento",
  },
  {
    slug: "caixa",
    label: "Fechamento de caixa",
    table: "cash_closings",
    description: "Confira os valores e finalize o movimento do dia.",
    action: "Fechar caixa",
  },
  {
    slug: "procedimentos",
    label: "Exames e preços",
    table: "exam_catalog",
    description: "Seu catálogo de procedimentos e formas de pagamento.",
    action: "Novo procedimento",
  },
  {
    slug: "funcionarios",
    label: "Funcionários",
    table: "employees",
    description: "Cuide de quem cuida da sua clínica.",
    action: "Novo funcionário",
  },
  {
    slug: "ponto",
    label: "Registro de ponto",
    table: "time_entries",
    description: "Sua jornada, registrada de um jeito simples.",
    action: "Ajustar ponto",
  },
  {
    slug: "horas",
    label: "Banco de horas",
    table: "time_entries",
    description: "Acompanhe as horas extras e o saldo de cada funcionário.",
    action: "",
  },
  {
    slug: "folgas",
    label: "Escala de folgas",
    table: "employee_days_off",
    description: "Planeje as folgas sem deixar o atendimento descoberto.",
    action: "Solicitar folga",
  },
  {
    slug: "vales",
    label: "Vales e adiantamentos",
    table: "salary_advances",
    description: "Solicitações, aprovações e controle dos adiantamentos.",
    action: "Solicitar vale",
  },
  {
    slug: "horarios",
    label: "Horários dos médicos",
    table: "doctor_schedules",
    description: "Configure os dias de atendimento e a cobertura de ultrassom.",
    action: "Novo horário",
  },
  {
    slug: "portal",
    label: "Portal do paciente",
    table: "exam_results",
    description: "Seu cuidado, sempre perto de você.",
    action: "",
  },
  {
    slug: "usuarios",
    label: "Gestão de usuários",
    table: "user_roles",
    description: "Gerencie as permissões da equipe com segurança.",
    action: "Atribuir acesso",
  },
] as const;
export type Module = (typeof modules)[number];
export function allowed(slug: string, role: string) {
  if (role === "admin") return true;
  if (role === "paciente") return ["portal", "agenda"].includes(slug);
  if (role === "medico") return ["agenda", "resultados", "horarios"].includes(slug);
  return slug !== "usuarios";
}

export function canWrite(slug: string, role: string) {
  if (role === "admin") return slug !== "horas" && slug !== "portal";
  if (role === "paciente") return slug === "agenda";
  if (role === "medico") return false;
  return [
    "agenda",
    "pacientes",
    "resultados",
    "medicos",
    "financeiro",
    "caixa",
    "procedimentos",
    "funcionarios",
    "horarios",
    "folgas",
    "vales",
  ].includes(slug);
}
export function scheduleMatches(row: Row, date: string) {
  return (
    Boolean(row["active"]) &&
    (row["specific_date"]
      ? row["specific_date"] === date
      : Number(row["day_of_week"]) === new Date(date + "T12:00:00").getDay())
  );
}
export function leaveCoverage(rows: ClinicData["rows"], date: string) {
  const ultrasound = rows.doctor_schedules.some(
    (r) => r["has_ultrasound"] && scheduleMatches(r, date),
  );
  const active = rows.employees.filter((r) => r["active"] && r["department"] === "Recepção");
  const absent = rows.employee_days_off.filter(
    (r) => r["off_date"] === date && r["status"] === "Aprovado",
  );
  const remaining = active.filter((e) => !absent.some((a) => a["employee_id"] === e.id)).length;
  return { ultrasound, remaining, available: !ultrasound || remaining > 1 };
}
