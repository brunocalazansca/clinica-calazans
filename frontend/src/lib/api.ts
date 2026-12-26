import { today, type ClinicData, type Row, type Table } from "./clinic";

export const API_BASE_URL = (
  import.meta.env["VITE_API_URL"] || "http://localhost:8000/api"
).replace(/\/+$/, "");

const AUTH_TOKEN_KEY = "calazans_auth_token";

type AuthEvent = "SIGNED_IN" | "SIGNED_OUT" | "USER_UPDATED";
type AuthListener = (event: AuthEvent) => void;

type ApiEnvelope<T> = {
  success: boolean;
  message?: string;
  data: T;
  meta?: {
    current_page: number;
    per_page: number;
    total: number;
    last_page: number;
  };
};

const authListeners = new Set<AuthListener>();

function emitAuthEvent(event: AuthEvent) {
  for (const listener of authListeners) {
    listener(event);
  }
}

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(AUTH_TOKEN_KEY);
}

export function setAuthToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem(AUTH_TOKEN_KEY, token);
  else window.localStorage.removeItem(AUTH_TOKEN_KEY);
}

export function onAuthStateChange(listener: AuthListener) {
  authListeners.add(listener);
  return {
    unsubscribe: () => {
      authListeners.delete(listener);
    },
  };
}

async function parseErrorMessage(response: Response): Promise<string> {
  try {
    const body = (await response.json()) as {
      message?: string;
      errors?: Record<string, string[]>;
    };
    if (body.errors) {
      const first = Object.values(body.errors).flat()[0];
      if (first) return first;
    }
    if (body.message) return body.message;
  } catch {
    // Fallback to HTTP status message when response body is not JSON.
  }
  return `Erro na requisição (${response.status}).`;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getAuthToken();
  const headers = new Headers(init.headers);
  headers.set("Accept", "application/json");
  if (!(init.body instanceof FormData) && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  if (response.status === 401) {
    setAuthToken(null);
    emitAuthEvent("SIGNED_OUT");
    throw new Error("Sua sessão expirou. Entre novamente.");
  }

  if (!response.ok) {
    throw new Error(await parseErrorMessage(response));
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export async function getSession(): Promise<{ token: string } | null> {
  const token = getAuthToken();
  return token ? { token } : null;
}

export async function signInWithPassword(email: string, password: string) {
  const res = await apiFetch<ApiEnvelope<{ user: Record<string, unknown>; token: string }>>(
    "/auth/login",
    {
      method: "POST",
      body: JSON.stringify({ email, password }),
    },
  );
  setAuthToken(res.data.token);
  emitAuthEvent("SIGNED_IN");
  return res.data;
}

export async function signUp(payload: { email: string; password: string; full_name: string }) {
  const res = await apiFetch<ApiEnvelope<{ user: Record<string, unknown>; token?: string }>>(
    "/auth/register",
    {
      method: "POST",
      body: JSON.stringify({
        name: payload.full_name,
        email: payload.email,
        password: payload.password,
      }),
    },
  );
  if (res.data.token) {
    setAuthToken(res.data.token);
    emitAuthEvent("SIGNED_IN");
  }
  return res.data;
}

export async function resetPasswordForEmail(email: string) {
  const res = await apiFetch<ApiEnvelope<{ email: string; dev_token?: string }>>(
    "/auth/forgot-password",
    {
      method: "POST",
      body: JSON.stringify({ email }),
    },
  );
  return { message: res.message, ...res.data };
}

export async function updatePassword(password: string, token?: string, email?: string) {
  return apiFetch<ApiEnvelope<null>>("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({
      password,
      ...(token ? { token } : {}),
      ...(email ? { email } : {}),
    }),
  });
}

export async function signInWithOAuth(provider: string) {
  window.location.assign(`${API_BASE_URL}/auth/${encodeURIComponent(provider)}`);
}

export async function signOut() {
  if (getAuthToken()) {
    try {
      await apiFetch<void>("/auth/logout", { method: "POST" });
    } catch {
      // Clear local session even if the API is unreachable.
    }
  }
  setAuthToken(null);
  emitAuthEvent("SIGNED_OUT");
}

function endpointForTable(table: Table): string | null {
  switch (table) {
    case "patients":
      return "/patients";
    case "employees":
      return "/employees";
    case "doctors":
      return "/schedules/doctors";
    case "doctor_schedules":
      return "/schedules/doctor-schedules";
    case "appointments":
      return "/schedules/appointments";
    case "exam_results":
      return "/exams";
    case "exam_catalog":
      return "/finance/catalog";
    case "financial_transactions":
      return "/finance/transactions";
    case "cash_closings":
      return "/finance/cash-closings";
    case "time_entries":
      return "/time-tracking";
    case "employee_days_off":
      return "/days-off";
    case "salary_advances":
      return "/salary-advances";
    case "profiles":
    case "user_roles":
    default:
      return null;
  }
}

async function safeList(path: string): Promise<Row[]> {
  try {
    const res = await apiFetch<ApiEnvelope<Row[]>>(`${path}${path.includes("?") ? "&" : "?"}per_page=100`);
    return Array.isArray(res.data) ? res.data : [];
  } catch {
    return [];
  }
}

export async function getClinicData(): Promise<ClinicData> {
  const meRes = await apiFetch<
    ApiEnvelope<{ id: number | string; name: string; email: string; role: string }>
  >("/auth/me");
  const me = meRes.data;
  const role = me.role || "paciente";
  const isStaff = role === "admin" || role === "recepcao";

  const emptyRows: Record<Table, Row[]> = {
    patients: [],
    employees: [],
    doctors: [],
    doctor_schedules: [],
    appointments: [],
    exam_results: [],
    exam_catalog: [],
    financial_transactions: [],
    cash_closings: [],
    time_entries: [],
    employee_days_off: [],
    salary_advances: [],
    profiles: [],
    user_roles: [],
  };

  const [
    patients,
    doctors,
    doctor_schedules,
    appointments,
    exam_results,
    employees,
    exam_catalog,
    financial_transactions,
    cash_closings,
    time_entries,
    employee_days_off,
    salary_advances,
    balancesRes,
    dashboardRes,
  ] = await Promise.all([
    safeList("/patients"),
    safeList("/schedules/doctors"),
    safeList("/schedules/doctor-schedules"),
    safeList("/schedules/appointments"),
    safeList("/exams"),
    isStaff ? safeList("/employees") : Promise.resolve([]),
    isStaff ? safeList("/finance/catalog") : Promise.resolve([]),
    isStaff ? safeList("/finance/transactions") : Promise.resolve([]),
    isStaff ? safeList("/finance/cash-closings") : Promise.resolve([]),
    isStaff ? safeList("/time-tracking") : Promise.resolve([]),
    isStaff ? safeList("/days-off") : Promise.resolve([]),
    isStaff ? safeList("/salary-advances") : Promise.resolve([]),
    isStaff
      ? apiFetch<ApiEnvelope<Array<{ employee_id: string; full_name: string; minutes: number }>>>(
          "/time-tracking/balances",
        ).catch(() => null)
      : Promise.resolve(null),
    isStaff
      ? apiFetch<ApiEnvelope<Record<string, unknown>>>(`/dashboard/metrics?day=${today()}`).catch(
          () => null,
        )
      : Promise.resolve(null),
  ]);

  const rows: Record<Table, Row[]> = {
    ...emptyRows,
    patients,
    doctors,
    doctor_schedules,
    appointments,
    exam_results,
    employees,
    exam_catalog,
    financial_transactions,
    cash_closings,
    time_entries,
    employee_days_off,
    salary_advances,
  };

  const balances: Row[] = (balancesRes?.data ?? []).map((b) => ({
    id: b.employee_id,
    full_name: b.full_name,
    minutes: b.minutes,
  }));

  const dash = dashboardRes?.data as
    | {
        daily_revenue?: { receipts_count?: number };
        exams_released_today?: number;
        appointments_today?: { total?: number; confirmed?: number; requested?: number };
        team?: { active_employees?: number; open_time_entries_today?: number };
        next_ultrasound_coverage?: {
          day: string;
          ultrasound: boolean;
          remaining: number;
          available: boolean;
        };
      }
    | undefined;

  return {
    demo: false,
    role,
    name: me.name,
    userId: String(me.id),
    rows,
    metrics: {
      finance: financial_transactions,
      balances,
      advances: salary_advances,
      ...(dash
        ? {
            dashboard: {
              released: Number(dash.exams_released_today ?? 0),
              appointments: Number(dash.appointments_today?.total ?? 0),
              confirmed: Number(dash.appointments_today?.confirmed ?? 0),
              requested: Number(dash.appointments_today?.requested ?? 0),
              open: Number(dash.team?.open_time_entries_today ?? 0),
              employees: Number(dash.team?.active_employees ?? 0),
              receipts: Number(dash.daily_revenue?.receipts_count ?? 0),
            },
            ...(dash.next_ultrasound_coverage
              ? { coverage: dash.next_ultrasound_coverage }
              : {}),
          }
        : {}),
    },
  };
}

export type ModuleRecordsParams = {
  table: Table;
  page: number;
  q?: string;
  date?: string;
  month?: string;
  status?: string;
  category?: string;
  payment?: string;
  employee?: string;
  size?: number;
};

export async function getModuleRecords(
  params: ModuleRecordsParams,
): Promise<{ rows: Row[]; count: number }> {
  const endpoint = endpointForTable(params.table);
  if (!endpoint) return { rows: [], count: 0 };

  const search = new URLSearchParams();
  search.set("page", String(params.page));
  search.set("per_page", String(params.size ?? 25));
  if (params.q) search.set("q", params.q);
  if (params.date) search.set("date", params.date);
  if (params.month) search.set("month", params.month);
  if (params.status) search.set("status", params.status);
  if (params.category) {
    search.set(
      params.table === "financial_transactions" || params.table === "exam_catalog"
        ? "financial_category"
        : "category",
      params.category,
    );
  }
  if (params.payment) search.set("payment_method", params.payment);
  if (params.employee) search.set("employee_id", params.employee);

  const res = await apiFetch<ApiEnvelope<Row[]>>(`${endpoint}?${search.toString()}`, {
    method: "GET",
  });

  return {
    rows: Array.isArray(res.data) ? res.data : [],
    count: res.meta?.total ?? (Array.isArray(res.data) ? res.data.length : 0),
  };
}

export async function saveClinicRecord(params: {
  table: Table;
  id?: string;
  values: Record<string, string | number | boolean | null>;
  file?: File | null;
}): Promise<Row> {
  const endpoint = endpointForTable(params.table);
  if (!endpoint) {
    throw new Error("Este módulo não possui persistência direta configurada.");
  }

  // Time entries manual adjustment (admin only)
  if (params.table === "time_entries") {
    const res = await apiFetch<ApiEnvelope<Row>>("/time-tracking/adjust", {
      method: "POST",
      body: JSON.stringify(params.values),
    });
    return res.data;
  }

  // Status decision endpoints for days-off and salary-advances
  if (
    params.id &&
    (params.table === "employee_days_off" || params.table === "salary_advances") &&
    "status" in params.values
  ) {
    const res = await apiFetch<ApiEnvelope<Row>>(
      `${endpoint}/${encodeURIComponent(params.id)}/decide`,
      {
        method: "PATCH",
        body: JSON.stringify(params.values),
      },
    );
    return res.data;
  }

  // Exam results with optional multipart file upload
  if (params.table === "exam_results" && params.file) {
    const formData = new FormData();
    for (const [k, v] of Object.entries(params.values)) {
      if (v !== null && v !== undefined && v !== "") {
        formData.append(k, String(v));
      }
    }
    formData.append("file", params.file);
    const targetUrl = params.id ? `${endpoint}/${encodeURIComponent(params.id)}` : endpoint;
    const res = await apiFetch<ApiEnvelope<Row>>(targetUrl, {
      method: "POST",
      body: formData,
    });
    return res.data;
  }

  const targetUrl = params.id ? `${endpoint}/${encodeURIComponent(params.id)}` : endpoint;
  const res = await apiFetch<ApiEnvelope<Row>>(targetUrl, {
    method: params.id ? "PUT" : "POST",
    body: JSON.stringify(params.values),
  });
  return res.data;
}

export async function deleteClinicRecord(params: { table: Table; id: string }) {
  const endpoint = endpointForTable(params.table);
  if (!endpoint) throw new Error("Operação de exclusão indisponível para este módulo.");
  await apiFetch<ApiEnvelope<null>>(`${endpoint}/${encodeURIComponent(params.id)}`, {
    method: "DELETE",
  });
  return { ok: true };
}

export async function punchClock(kind: "clock_in" | "lunch_out" | "lunch_in" | "clock_out") {
  await apiFetch<ApiEnvelope<Row>>("/time-tracking/punch", {
    method: "POST",
    body: JSON.stringify({ kind }),
  });
  return { ok: true };
}

export async function getClinicMetrics(day: string) {
  const month = day.slice(0, 7);
  const [finance, balancesRes, advances] = await Promise.all([
    safeList(`/finance/transactions?date=${encodeURIComponent(day)}`),
    apiFetch<ApiEnvelope<Array<{ employee_id: string; full_name: string; minutes: number }>>>(
      "/time-tracking/balances",
    ).catch(() => ({ data: [] })),
    safeList(`/salary-advances?month=${encodeURIComponent(month)}`),
  ]);

  return {
    finance,
    balances: (balancesRes.data ?? []).map((b) => ({
      id: b.employee_id,
      full_name: b.full_name,
      minutes: b.minutes,
    })),
    advances,
  };
}

export async function getLeaveCalendar(monthStart: string) {
  const month = monthStart.slice(0, 7);
  const res = await apiFetch<
    ApiEnvelope<Array<{ day: string; ultrasound: boolean; remaining: number; available: boolean }>>
  >(`/days-off/calendar?month=${encodeURIComponent(month)}`, { method: "GET" });
  return res.data;
}

export async function getAvailableSlots(doctor: string, day: string) {
  const search = new URLSearchParams({ doctor_id: doctor, date: day });
  const res = await apiFetch<ApiEnvelope<Array<{ slot: string; service: string }>>>(
    `/schedules/available-slots?${search.toString()}`,
    { method: "GET" },
  );
  return res.data;
}

export async function getExamFileUrl(examId: string, download: boolean): Promise<{ url: string }> {
  const search = new URLSearchParams({ download: String(download) });
  const res = await apiFetch<ApiEnvelope<{ url: string }>>(
    `/exams/${encodeURIComponent(examId)}/open?${search.toString()}`,
    { method: "GET" },
  );
  return { url: res.data.url };
}
