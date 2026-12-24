import { createServerFn } from "@tanstack/react-start";
import { getRequestHeader } from "@tanstack/react-start/server";
import { createClient } from "@supabase/supabase-js";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { tables, type ClinicData, type Table, type Row } from "./clinic";
import { demoData } from "./clinic-demo";
export const getClinicData = createServerFn({ method: "GET" }).handler(
  async (): Promise<ClinicData> => {
    const auth = getRequestHeader("authorization");
    if (!auth?.startsWith("Bearer ")) return demoData();
    const db = createClient(
      process.env["SUPABASE_URL"]!,
      process.env["SUPABASE_PUBLISHABLE_KEY"]!,
      {
        global: { headers: { Authorization: auth } },
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
    const { data: user, error } = await db.auth.getUser(auth.slice(7));
    if (error || !user.user) throw new Error("Sua sessão expirou. Entre novamente.");
    const { data: roles } = await db.from("user_roles").select("role").eq("user_id", user.user.id);
    const rank = ["admin", "recepcao", "medico", "paciente"];
    const role = rank.find((r) => roles?.some((v) => v["role"] === r)) ?? "paciente";
    const result: Array<readonly [Table, Row[]]> = [];
    for (let i = 0; i < tables.length; i += 5) {
      result.push(
        ...(await Promise.all(
          tables.slice(i, i + 5).map(async (t) => {
            const { data, error: e } = await db.from(t).select("*").order("id").limit(100);
            if (e) throw new Error("Não foi possível carregar os dados da clínica.");
            return [t, (data ?? []) as Row[]] as const;
          }),
        )),
      );
    }
    const { data: metrics, error: metricError } = await db.rpc("clinic_metrics", {
      day: new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" }),
    });
    if (metricError) throw new Error("Não foi possível calcular os resumos.");
    const rows = Object.fromEntries(result) as Record<Table, Row[]>;
    return {
      demo: false,
      role,
      name: String(
        rows.profiles.find((p) => p.id === user.user.id)?.["full_name"] ?? "Minha conta",
      ),
      userId: user.user.id,
      rows,
      metrics,
    };
  },
);
const input = z.object({
  table: z.enum(tables),
  id: z.string().optional(),
  values: z.record(z.string(), z.union([z.string(), z.number(), z.boolean(), z.null()])),
});
export const saveClinicRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(input)
  .handler(async ({ data, context }) => {
    // The caller's bearer token and database policies govern every write, including role assignment.
    const { createClient } = await import("@supabase/supabase-js");
    const db = createClient(
      process.env["SUPABASE_URL"]!,
      process.env["SUPABASE_PUBLISHABLE_KEY"]!,
      {
        global: { headers: { Authorization: getRequestHeader("authorization") ?? "" } },
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
    const immutable = [
      "id",
      "created_at",
      "recorded_by",
      "uploaded_by",
      "closed_by_user_id",
      "closed_by_name",
      "approved_by",
      "approved_at",
      "system_total_cash",
      "system_total_card",
      "total_laboratorial",
      "total_clinico",
      "total_imagem",
      "overtime_minutes",
      "hours_deducted",
      "viewed_at",
      "downloaded_at",
    ];
    const values = Object.fromEntries(
      Object.entries(data.values).filter(([k]) => !immutable.includes(k)),
    );
    if (data.table === "profiles" && data.id !== context.userId)
      throw new Error("Você só pode alterar seu próprio perfil.");
    if (data.table === "time_entries") {
      const { data: id, error } = await db.rpc("clinic_adjust_clock", {
        employee: values["employee_id"],
        day: values["entry_date"],
        arrival: values["clock_in"],
        lunch_leave: values["lunch_out"],
        lunch_return: values["lunch_in"],
        departure: values["clock_out"],
        justification: values["notes"],
      });
      if (error) throw new Error(error.message);
      return { id } as Row;
    }
    const q = data.id
      ? db.from(data.table).update(values).eq("id", data.id)
      : db.from(data.table).insert([values]);
    const { data: row, error } = await q.select().single();
    if (error) {
      if (error.code === "23505")
        throw new Error("Já existe um registro ou agendamento para esses dados.");
      if (error.code === "42501") throw new Error("Seu perfil não tem permissão para esta ação.");
      throw new Error(error.message);
    }
    return row as Row;
  });
export const punchClock = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.enum(["clock_in", "lunch_out", "lunch_in", "clock_out"]))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("punch_clock", { kind: data });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

const recordInput = z.object({
  table: z.enum(tables),
  page: z.number().int().positive(),
  q: z.string().default(""),
  date: z.string().default(""),
  month: z.string().default(""),
  status: z.string().default(""),
  category: z.string().default(""),
  payment: z.string().default(""),
  employee: z.string().default(""),
  size: z.number().int().min(1).max(100).default(25),
});
export const getModuleRecords = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator(recordInput)
  .handler(async ({ data }) => {
    const db = createClient(
      process.env["SUPABASE_URL"]!,
      process.env["SUPABASE_PUBLISHABLE_KEY"]!,
      {
        global: { headers: { Authorization: getRequestHeader("authorization") ?? "" } },
        auth: { persistSession: false, autoRefreshToken: false },
      },
    );
    const links: Partial<Record<Table, string>> = {
      appointments: "*,patients(full_name),doctors(full_name)",
      exam_results: "*,patients(full_name),doctors(full_name)",
      financial_transactions: "*,patients(full_name),exam_catalog(name)",
      time_entries: "*,employees(full_name)",
      salary_advances: "*,employees(full_name)",
      employee_days_off: "*,employees(full_name)",
      doctor_schedules: "*,doctors(full_name)",
    };
    const dateFields: Partial<Record<Table, string>> = {
      appointments: "scheduled_date",
      exam_results: "exam_date",
      financial_transactions: "transaction_date",
      cash_closings: "closing_date",
      time_entries: "entry_date",
      salary_advances: "request_date",
      employee_days_off: "off_date",
      doctor_schedules: "specific_date",
    };
    const textFields: Partial<Record<Table, string>> = {
      patients: "full_name",
      employees: "full_name",
      doctors: "full_name",
      exam_catalog: "name",
      profiles: "full_name",
      exam_results: "title",
    };
    let query = db.from(data.table).select(links[data.table] ?? "*", { count: "exact" });
    const dateField = dateFields[data.table];
    if (dateField && data.date) query = query.eq(dateField, data.date);
    if (dateField && data.month && !data.date) {
      const start = data.month + "-01";
      const end = new Date(start + "T12:00:00");
      end.setMonth(end.getMonth() + 1);
      query = query.gte(dateField, start).lt(dateField, end.toISOString().slice(0, 10));
    }
    if (data.q && textFields[data.table])
      query = query.ilike(textFields[data.table]!, `%${data.q}%`);
    if (data.status) query = query.eq("status", data.status);
    if (data.category)
      query = query.eq(
        data.table === "exam_results" ? "category" : "financial_category",
        data.category,
      );
    if (data.payment) query = query.eq("payment_method", data.payment);
    if (data.employee) query = query.eq("employee_id", data.employee);
    query = query.order(dateField ?? "id", { ascending: false }).order("id");
    const offset = (data.page - 1) * data.size;
    let rows: Row[] = [];
    let count = 0;
    while (rows.length < data.size) {
      const {
        data: records,
        error,
        count: total,
      } = await query.range(offset + rows.length, offset + data.size - 1);
      if (error) throw new Error("Não foi possível carregar esta lista.");
      count = total ?? 0;
      if (!records?.length) break;
      rows.push(
        ...records.map((r: any) => {
          const { patients, doctors, employees, exam_catalog, ...rest } = r;
          return {
            ...rest,
            patient_name: patients?.full_name ?? null,
            doctor_name: doctors?.full_name ?? null,
            employee_name: employees?.full_name ?? null,
            procedure_name: exam_catalog?.name ?? null,
          } as Row;
        }),
      );
      if (offset + rows.length >= count) break;
    }
    return { rows, count };
  });
export const deleteClinicRecord = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(z.object({ table: z.enum(tables), id: z.string().uuid() }))
  .handler(async ({ data, context }) => {
    if (
      ![
        "patients",
        "doctors",
        "doctor_schedules",
        "exam_catalog",
        "employees",
        "appointments",
        "user_roles",
      ].includes(data.table)
    )
      throw new Error("Este registro não pode ser excluído.");
    const { data: deleted, error } = await context.supabase
      .from(data.table)
      .delete()
      .eq("id", data.id)
      .select("id");
    if (error) throw new Error("Registro vinculado a outros dados ou sem permissão para excluir.");
    if (!deleted?.length) throw new Error("Seu perfil não pode excluir este registro.");
    return { ok: true };
  });
