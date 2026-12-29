import { today, type ClinicData, type Row, type Table } from "./clinic";

export const API_BASE_URL = (
  import.meta.env["VITE_API_URL"] || "http://localhost:8000/api"
).replace(/\/+$/, "");

const AUTH_TOKEN_KEY = "calazans_auth_token";

export interface SessionUser {
  id: number | string;
  name: string;
  username?: string | null;
  email: string | null;
  cpf?: string | null;
  phone?: string | null;
  role: string;
  roles: string[];
  permissions?: string[];
  has_quick_pin: boolean;
  active?: boolean;
  onboarding_completed_at?: string | null;
  needs_onboarding?: boolean;
}

type AuthEvent = "SIGNED_IN" | "SIGNED_OUT" | "USER_UPDATED";
type AuthListener = (event: AuthEvent, user?: SessionUser | null) => void;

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
let cachedAuthUser: SessionUser | null = null;
let inFlightMePromise: Promise<SessionUser> | null = null;

function emitAuthEvent(event: AuthEvent, user?: SessionUser | null) {
  for (const listener of authListeners) {
    listener(event, user);
  }
}

export function getCachedAuthUser(): SessionUser | null {
  return cachedAuthUser;
}

export function setCachedAuthUser(user: SessionUser | null) {
  cachedAuthUser = user;
}

export function getAuthToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.localStorage.getItem(AUTH_TOKEN_KEY);
}

export function setAuthToken(token: string | null) {
  if (typeof window === "undefined") return;
  if (token) window.localStorage.setItem(AUTH_TOKEN_KEY, token);
  else {
    window.localStorage.removeItem(AUTH_TOKEN_KEY);
    cachedAuthUser = null;
    inFlightMePromise = null;
  }
}

export async function fetchCurrentUser(force = false): Promise<SessionUser> {
  if (!force && cachedAuthUser) {
    return cachedAuthUser;
  }
  if (!force && inFlightMePromise) {
    return inFlightMePromise;
  }

  inFlightMePromise = apiFetch<ApiEnvelope<SessionUser>>("/auth/me")
    .then((res) => {
      cachedAuthUser = res.data;
      emitAuthEvent("USER_UPDATED", res.data);
      return res.data;
    })
    .finally(() => {
      inFlightMePromise = null;
    });

  return inFlightMePromise;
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

export async function signInWithPassword(identifier: string, password: string) {
  const res = await apiFetch<
    ApiEnvelope<{
      user: SessionUser;
      token?: string;
      first_access_required?: boolean;
      activation_token?: string;
    }>
  >("/auth/login", {
    method: "POST",
    body: JSON.stringify({ identifier: identifier.trim(), password }),
  });
  if (res.data.token) {
    setAuthToken(res.data.token);
    setCachedAuthUser(res.data.user);
    emitAuthEvent("SIGNED_IN", res.data.user);
  }
  return res.data;
}

export async function resetPatientPortalPassword(
  patientId: string,
): Promise<{ username: string; password: string }> {
  const res = await apiFetch<ApiEnvelope<{ username: string; password: string }>>(
    `/patients/${encodeURIComponent(patientId)}/reset-portal-password`,
    { method: "POST" },
  );
  return res.data;
}

export async function signUp(payload: {
  email: string;
  password: string;
  full_name: string;
  cpf?: string;
  phone?: string;
}) {
  const res = await apiFetch<ApiEnvelope<{ user: SessionUser; token?: string }>>("/auth/register", {
    method: "POST",
    body: JSON.stringify({
      name: payload.full_name,
      email: payload.email,
      password: payload.password,
      ...(payload.cpf?.trim() ? { cpf: payload.cpf.trim() } : {}),
      ...(payload.phone?.trim() ? { phone: payload.phone.trim() } : {}),
    }),
  });
  if (res.data.token) {
    setAuthToken(res.data.token);
    setCachedAuthUser(res.data.user);
    emitAuthEvent("SIGNED_IN", res.data.user);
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

export async function completeRegistration(payload: {
  email?: string;
  token?: string;
  password?: string;
  password_confirmation?: string;
  cpf: string;
  phone: string;
  quick_pin: string;
}): Promise<{ user: SessionUser; token?: string }> {
  const res = await apiFetch<ApiEnvelope<{ user: SessionUser; token?: string }>>(
    "/auth/complete-registration",
    {
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
  if (res.data.token) {
    setAuthToken(res.data.token);
  }
  setCachedAuthUser(res.data.user);
  emitAuthEvent("USER_UPDATED", res.data.user);
  return res.data;
}

export async function updateUserStatus(userId: string, active: boolean): Promise<SessionUser> {
  const res = await apiFetch<ApiEnvelope<SessionUser>>(
    `/users/${encodeURIComponent(userId)}/status`,
    {
      method: "PATCH",
      body: JSON.stringify({ active }),
    },
  );
  return res.data;
}

export async function resendUserActivation(userId: string): Promise<{
  user_id: number;
  email: string;
  activation_url: string;
  expires_at: string;
}> {
  const res = await apiFetch<
    ApiEnvelope<{
      user_id: number;
      email: string;
      activation_url: string;
      expires_at: string;
    }>
  >(`/users/${encodeURIComponent(userId)}/resend-activation`, {
    method: "POST",
  });
  return res.data;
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
      return "/users";
    default:
      return null;
  }
}

async function safeList(path: string): Promise<Row[]> {
  try {
    const sep = path.includes("?") ? "&" : "?";
    const first = await apiFetch<ApiEnvelope<Row[]>>(`${path}${sep}per_page=100&page=1`);
    const rows = Array.isArray(first.data) ? [...first.data] : [];
    const lastPage = first.meta?.last_page ?? 1;
    if (lastPage > 1) {
      const restPages = Array.from({ length: lastPage - 1 }, (_, i) => i + 2);
      const responses = await Promise.all(
        restPages.map((p) => apiFetch<ApiEnvelope<Row[]>>(`${path}${sep}per_page=100&page=${p}`)),
      );
      for (const res of responses) {
        if (Array.isArray(res.data)) {
          rows.push(...res.data);
        }
      }
    }
    return rows;
  } catch {
    return [];
  }
}

export function buildEmptyClinicRows(): Record<Table, Row[]> {
  return {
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
}

export function buildClinicSessionFromUser(me: SessionUser): ClinicData {
  return {
    demo: false,
    role: me.role || "paciente",
    name: me.name,
    userId: String(me.id),
    needsOnboarding: Boolean(me.needs_onboarding),
    rows: buildEmptyClinicRows(),
  };
}

/**
 * Lightweight session bootstrap: reuses user seeded by POST /auth/login (0 requests)
 * or performs a single deduplicated GET /auth/me on cold reload / Google OAuth redirect.
 */
export async function getClinicData(): Promise<ClinicData> {
  const me = await fetchCurrentUser();
  return buildClinicSessionFromUser(me);
}

export async function getLookupTable(table: Table): Promise<Row[]> {
  const endpoint = endpointForTable(table);
  if (!endpoint) return [];
  return safeList(endpoint);
}

export interface DashboardPayload {
  date: string;
  daily_revenue: {
    cash: number;
    card: number;
    total: number;
    receipts_count: number;
  };
  exams_released_today: number;
  exams_pending_count: number;
  appointments_today: {
    total: number;
    confirmed: number;
    requested: number;
  };
  team: {
    active_employees: number;
    open_time_entries_today: number;
  };
  next_ultrasound_coverage: {
    day: string;
    ultrasound: boolean;
    remaining: number;
    available: boolean;
  } | null;
  monthly_advances: {
    month: string;
    total_all: number;
    total_pending: number;
    pending_count: number;
    total_approved: number;
    total_deducted: number;
  };
  finance_series: Array<{
    transaction_date: string;
    financial_category: string;
    payment_method: string;
    amount: number;
  }>;
  overtime_balances: Array<{
    employee_id: string;
    full_name: string;
    minutes: number;
    formatted?: string;
  }>;
  recent_exams: Row[];
  today_appointments: Row[];
}

export async function getDashboardData(day: string = today()): Promise<DashboardPayload> {
  const metricsRes = await apiFetch<ApiEnvelope<DashboardPayload>>(
    `/dashboard/metrics?day=${encodeURIComponent(day)}`,
  );

  return {
    ...metricsRes.data,
    recent_exams: Array.isArray(metricsRes.data.recent_exams) ? metricsRes.data.recent_exams : [],
    today_appointments: Array.isArray(metricsRes.data.today_appointments)
      ? metricsRes.data.today_appointments
      : [],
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
  patient_id?: string;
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
  if (params.patient_id) search.set("patient_id", params.patient_id);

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
  values: Record<string, string | number | boolean | string[] | null>;
  file?: File | null;
}): Promise<Row> {
  const endpoint = endpointForTable(params.table);
  if (!endpoint) {
    throw new Error("Este módulo não possui persistência direta configurada.");
  }

  // User role assignment (admin only, enforces last-admin protection)
  if (params.table === "user_roles") {
    const targetId = params.id ?? (params.values["user_id"] ? String(params.values["user_id"]) : "");
    if (params.id) {
      const res = await apiFetch<ApiEnvelope<Row>>(
        `/users/${encodeURIComponent(params.id)}/role`,
        {
          method: "PUT",
          body: JSON.stringify({ role: params.values["role"] }),
        },
      );
      return res.data;
    }
    const res = await apiFetch<ApiEnvelope<Row>>("/users/role", {
      method: "POST",
      body: JSON.stringify({
        user_id: Number(targetId),
        role: params.values["role"],
      }),
    });
    return res.data;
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
      if (v === null || v === undefined || v === "") continue;
      if (Array.isArray(v)) {
        for (const item of v) {
          if (item !== null && item !== undefined && item !== "") {
            formData.append(`${k}[]`, String(item));
          }
        }
      } else {
        formData.append(k, typeof v === "boolean" ? (v ? "1" : "0") : String(v));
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
  const targetUrl =
    params.table === "user_roles"
      ? `${endpoint}/${encodeURIComponent(params.id)}/role`
      : `${endpoint}/${encodeURIComponent(params.id)}`;
  await apiFetch<ApiEnvelope<null>>(targetUrl, {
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

export async function getClinicMetrics(
  day: string,
  scope: "finance" | "balances" | "advances" | "all" = "all",
) {
  const month = day.slice(0, 7);
  const [finance, balancesRes, advances] = await Promise.all([
    scope === "finance" || scope === "all"
      ? safeList(`/finance/transactions?date=${encodeURIComponent(day)}`)
      : Promise.resolve([] as Row[]),
    scope === "balances" || scope === "all"
      ? apiFetch<ApiEnvelope<Array<{ employee_id: string; full_name: string; minutes: number }>>>(
          "/time-tracking/balances",
        ).catch(() => ({ data: [] }))
      : Promise.resolve({ data: [] }),
    scope === "advances" || scope === "all"
      ? safeList(`/salary-advances?month=${encodeURIComponent(month)}`)
      : Promise.resolve([] as Row[]),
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

export async function uploadExamResultFile(
  examId: string,
  file: File,
  notes?: string,
): Promise<Row> {
  const formData = new FormData();
  formData.append("file", file);
  if (notes && notes.trim()) {
    formData.append("notes", notes.trim());
  }
  const res = await apiFetch<ApiEnvelope<Row>>(
    `/exams/${encodeURIComponent(examId)}/result`,
    {
      method: "POST",
      body: formData,
    },
  );
  return res.data;
}
