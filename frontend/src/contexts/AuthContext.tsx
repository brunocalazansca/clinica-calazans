import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  fetchCurrentUser,
  getAuthToken,
  getCachedAuthUser,
  onAuthStateChange,
  setCachedAuthUser,
} from "@/lib/api";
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
  const [user, setUser] = useState<AuthUser | null>(() => getCachedAuthUser());
  const [loading, setLoading] = useState(false);
  const [demoPinReady, setDemoPinReady] = useState(true);

  const refreshUser = useCallback(async (force = false) => {
    if (!getAuthToken()) {
      setUser(null);
      return;
    }
    if (!force && getCachedAuthUser()) {
      setUser(getCachedAuthUser());
      return;
    }
    setLoading(true);
    try {
      const me = await fetchCurrentUser(force);
      setUser(me);
    } catch {
      setUser(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (getAuthToken() && !getCachedAuthUser()) {
      void refreshUser(false);
    }
    const sub = onAuthStateChange((event, eventUser) => {
      if (event === "SIGNED_OUT") {
        setUser(null);
      } else if (eventUser) {
        setUser(eventUser);
      } else {
        void refreshUser(false);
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
        setCachedAuthUser(user ? { ...user, has_quick_pin: true } : null);
        await refreshUser(true);
      }
    },
    [refreshUser, user],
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

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      isAuthenticated: Boolean(user),
      isDemo,
      hasQuickPin: isDemo ? demoPinReady : Boolean(user?.has_quick_pin),
      loading,
      refreshUser: () => refreshUser(true),
      setupPin,
      verifyPin,
      forgotPassword: authService.forgotPassword,
      resetPassword: authService.resetPassword,
      logout,
    }),
    [user, isDemo, demoPinReady, loading, refreshUser, setupPin, verifyPin, logout],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth deve ser utilizado dentro de AuthProvider.");
  }
  return ctx;
}
