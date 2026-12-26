import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { getAuthToken, onAuthStateChange } from "@/lib/api";
import { authService, type AuthUser } from "@/services/authService";

interface AuthContextValue {
  user: AuthUser | null;
  isAuthenticated: boolean;
  isDemo: boolean;
  hasQuickPin: boolean;
  loading: boolean;
  refreshUser: () => Promise<void>;
  setupPin: (pin: string, password?: string) => Promise<void>;
  verifyPin: (pin: string) => Promise<boolean>;
  forgotPassword: (email: string) => Promise<{ message: string; dev_token?: string }>;
  resetPassword: (payload: {
    email: string;
    token: string;
    password: string;
  }) => Promise<{ message: string }>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [loading, setLoading] = useState(false);
  const [demoPinReady, setDemoPinReady] = useState(true);

  const refreshUser = useCallback(async () => {
    if (!getAuthToken()) {
      setUser(null);
      return;
    }
    setLoading(true);
    try {
      const me = await authService.me();
      setUser(me);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshUser();
    const sub = onAuthStateChange((event) => {
      if (event === "SIGNED_OUT") {
        setUser(null);
      } else {
        void refreshUser();
      }
    });
    return () => sub.unsubscribe();
  }, [refreshUser]);

  const setupPin = useCallback(
    async (pin: string, password?: string) => {
      await authService.setupPin(pin, password);
      if (!getAuthToken()) {
        setDemoPinReady(true);
      } else {
        await refreshUser();
      }
    },
    [refreshUser],
  );

  const verifyPin = useCallback(async (pin: string) => {
    const res = await authService.verifyPin(pin);
    return res.verified;
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    setUser(null);
  }, []);

  const isDemo = !getAuthToken();

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isDemo,
        hasQuickPin: isDemo ? demoPinReady : Boolean(user?.has_quick_pin),
        loading,
        refreshUser,
        setupPin,
        verifyPin,
        forgotPassword: authService.forgotPassword,
        resetPassword: authService.resetPassword,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth deve ser utilizado dentro de AuthProvider.");
  }
  return ctx;
}
