import axios, { AxiosError } from "axios";
import { API_BASE_URL, getAuthToken, setAuthToken } from "@/lib/api";

export interface ApiEnvelope<T> {
  success: boolean;
  message?: string;
  data: T;
  meta?: {
    current_page: number;
    per_page: number;
    total: number;
    last_page: number;
  };
}

export const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json",
  },
});

api.interceptors.request.use((config) => {
  const token = getAuthToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError<{ message?: string; errors?: Record<string, string[]> }>) => {
    if (error.response?.status === 401) {
      setAuthToken(null);
    }
    const body = error.response?.data;
    if (body?.errors) {
      const first = Object.values(body.errors).flat()[0];
      if (first) return Promise.reject(new Error(first));
    }
    if (body?.message) {
      return Promise.reject(new Error(body.message));
    }
    return Promise.reject(error);
  },
);

export function isDemoSession(): boolean {
  return !getAuthToken();
}
