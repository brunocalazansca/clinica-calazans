import type { ClinicData, Row, Table } from "./clinic";
import { demoData } from "./clinic-demo";

export const API_BASE_URL = (
  import.meta.env["VITE_API_URL"] || "http://localhost:8000/api"
).replace(/\/+$/, "");

const AUTH_TOKEN_KEY = "calazans_auth_token";

type AuthEvent = "SIGNED_IN" | "SIGNED_OUT" | "USER_UPDATED";
type AuthListener = (event: AuthEvent) => void;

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
  const data = await apiFetch<{ token: string }>("/auth/login", {
    method: "POST",
    body: JSON.stringify({ email, password }),
  });
  setAuthToken(data.token);
  emitAuthEvent("SIGNED_IN");
  return data;
}

export async function signUp(payload: { email: string; password: string; full_name: string }) {
  const data = await apiFetch<{ token?: string; message?: string }>("/auth/register", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  if (data.token) {
    setAuthToken(data.token);
    emitAuthEvent("SIGNED_IN");
  }
  return data;
}

export async function resetPasswordForEmail(email: string) {
  return apiFetch<{ message?: string }>("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify({ email }),
  });
}

export async function updatePassword(password: string, token?: string) {
  return apiFetch<{ message?: string }>("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify({ password, ...(token ? { token } : {}) }),
  });
}

export async function signInWithOAuth(provider: string) {
  window.location.assign(`${API_BASE_URL}/auth/${encodeURIComponent(provider)}/redirect`);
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

export async function getClinicData(): Promise<ClinicData> {
  if (!getAuthToken()) return demoData();
  return apiFetch<ClinicData>("/clinic/bootstrap", { method: "GET" });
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
  const search = new URLSearchParams();
  search.set("page", String(params.page));
  search.set("size", String(params.size ?? 25));
  if (params.q) search.set("q", params.q);
  if (params.date) search.set("date", params.date);
  if (params.month) search.set("month", params.month);
  if (params.status) search.set("status", params.status);
  if (params.category) search.set("category", params.category);
  if (params.payment) search.set("payment", params.payment);
  if (params.employee) search.set("employee", params.employee);

  return apiFetch<{ rows: Row[]; count: number }>(
    `/clinic/records/${encodeURIComponent(params.table)}?${search.toString()}`,
    { method: "GET" },
  );
}

export async function saveClinicRecord(params: {
  table: Table;
  id?: string;
  values: Record<string, string | number | boolean | null>;
}): Promise<Row> {
  const endpoint = params.id
    ? `/clinic/records/${encodeURIComponent(params.table)}/${encodeURIComponent(params.id)}`
    : `/clinic/records/${encodeURIComponent(params.table)}`;

  return apiFetch<Row>(endpoint, {
    method: params.id ? "PUT" : "POST",
    body: JSON.stringify(params.values),
  });
}

export async function deleteClinicRecord(params: { table: Table; id: string }) {
  return apiFetch<{ ok: boolean }>(
    `/clinic/records/${encodeURIComponent(params.table)}/${encodeURIComponent(params.id)}`,
    { method: "DELETE" },
  );
}

export async function punchClock(kind: "clock_in" | "lunch_out" | "lunch_in" | "clock_out") {
  return apiFetch<{ ok: boolean }>("/clinic/time-entries/punch", {
    method: "POST",
    body: JSON.stringify({ kind }),
  });
}

export async function getClinicMetrics(day: string) {
  const search = new URLSearchParams({ day });
  return apiFetch<{ finance: Row[]; balances: Row[]; advances: Row[] }>(
    `/clinic/metrics?${search.toString()}`,
    { method: "GET" },
  );
}

export async function getLeaveCalendar(monthStart: string) {
  const search = new URLSearchParams({ month_start: monthStart });
  return apiFetch<Array<{ day: string; ultrasound: boolean; remaining: number; available: boolean }>>(
    `/clinic/leave-calendar?${search.toString()}`,
    { method: "GET" },
  );
}

export async function getAvailableSlots(doctor: string, day: string) {
  const search = new URLSearchParams({ doctor, day });
  return apiFetch<Array<{ slot: string; service: string }>>(
    `/clinic/available-slots?${search.toString()}`,
    { method: "GET" },
  );
}

export async function uploadExamFile(patientId: string, file: File): Promise<{ file_path: string }> {
  const formData = new FormData();
  formData.append("patient_id", patientId);
  formData.append("file", file);
  return apiFetch<{ file_path: string }>("/clinic/exam-results/upload", {
    method: "POST",
    body: formData,
  });
}

export async function removeExamFile(filePath: string) {
  return apiFetch<void>("/clinic/exam-results/upload", {
    method: "DELETE",
    body: JSON.stringify({ file_path: filePath }),
  });
}

export async function getExamFileUrl(examId: string, download: boolean): Promise<{ url: string }> {
  const search = new URLSearchParams({ download: String(download) });
  return apiFetch<{ url: string }>(
    `/clinic/exam-results/${encodeURIComponent(examId)}/file?${search.toString()}`,
    { method: "GET" },
  );
}
