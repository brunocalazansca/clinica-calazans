import { setAuthToken } from "@/lib/api";
import { api, isDemoSession, type ApiEnvelope } from "./api";

export interface AuthUser {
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

const DEMO_PIN_KEY = "calazans_demo_pin";

export const authService = {
  async me(): Promise<AuthUser | null> {
    if (isDemoSession()) return null;
    const { data } = await api.get<ApiEnvelope<AuthUser>>("/auth/me");
    return data.data;
  },

  async login(identifier: string, password: string): Promise<{ user: AuthUser; token: string }> {
    const { data } = await api.post<ApiEnvelope<{ user: AuthUser; token: string }>>("/auth/login", {
      identifier: identifier.trim(),
      password,
    });
    setAuthToken(data.data.token);
    return data.data;
  },

  async register(payload: {
    name: string;
    email: string;
    password: string;
  }): Promise<{ user: AuthUser; token: string }> {
    const { data } = await api.post<ApiEnvelope<{ user: AuthUser; token: string }>>(
      "/auth/register",
      payload,
    );
    setAuthToken(data.data.token);
    return data.data;
  },

  async logout(): Promise<void> {
    if (!isDemoSession()) {
      try {
        await api.post("/auth/logout");
      } catch {
        // Ignore network errors while clearing local session.
      }
    }
    setAuthToken(null);
  },

  async setupPin(pin: string, password?: string): Promise<{ has_quick_pin: boolean }> {
    if (isDemoSession()) {
      if (!/^\d{4,6}$/.test(pin)) {
        throw new Error("O PIN rápido deve conter entre 4 e 6 dígitos numéricos.");
      }
      window.localStorage.setItem(DEMO_PIN_KEY, pin);
      return { has_quick_pin: true };
    }

    const { data } = await api.post<ApiEnvelope<{ has_quick_pin: boolean }>>("/auth/pin/setup", {
      pin,
      ...(password ? { password } : {}),
    });
    return data.data;
  },

  async verifyPin(pin: string): Promise<{ verified: boolean; verified_at: string }> {
    if (isDemoSession()) {
      const saved = window.localStorage.getItem(DEMO_PIN_KEY) ?? "1234";
      if (pin !== saved) {
        throw new Error("PIN incorreto. No modo demonstração use o PIN configurado (padrão: 1234).");
      }
      return { verified: true, verified_at: new Date().toISOString() };
    }

    const { data } = await api.post<ApiEnvelope<{ verified: boolean; verified_at: string }>>(
      "/auth/pin/verify",
      { pin },
    );
    return data.data;
  },

  async forgotPassword(email: string): Promise<{ message: string; dev_token?: string }> {
    const { data } = await api.post<
      ApiEnvelope<{ email: string; reset_token_issued: boolean; dev_token?: string }>
    >("/auth/forgot-password", { email });
    return {
      message:
        data.message ?? "Se o e-mail estiver cadastrado, enviaremos as instruções de recuperação.",
      ...(data.data.dev_token ? { dev_token: data.data.dev_token } : {}),
    };
  },

  async resetPassword(payload: {
    email: string;
    token: string;
    password: string;
  }): Promise<{ message: string }> {
    const { data } = await api.post<ApiEnvelope<null>>("/auth/reset-password", payload);
    return { message: data.message ?? "Senha redefinida com sucesso." };
  },
};
