import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchCurrentUser,
  getAuthToken,
  getCachedAuthUser,
  onAuthStateChange,
  setCachedAuthUser,
} from "@/lib/api";
import { authService, type AuthUser } from "@/services/authService";

export const AUTH_ME_QUERY_KEY = ["auth", "me"] as const;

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
  const queryClient = useQueryClient();
  const [hasToken, setHasToken] = useState<boolean>(() => Boolean(getAuthToken()));
  const [demoPinReady, setDemoPinReady] = useState(true);

  const meQuery = useQuery<AuthUser | null>({
    queryKey: AUTH_ME_QUERY_KEY,
    queryFn: () => fetchCurrentUser(false),
    initialData: () => getCachedAuthUser() ?? undefined,
    staleTime: 1000 * 60 * 5,
    refetchOnWindowFocus: false,
    refetchOnMount: false,
    retry: false,
    enabled: hasToken,
  });

  useEffect(() => {
    const sub = onAuthStateChange((event, eventUser) => {
      if (event === "SIGNED_OUT") {
        setHasToken(false);
        queryClient.setQueryData<AuthUser | null>(AUTH_ME_QUERY_KEY, null);
        queryClient.removeQueries({ queryKey: AUTH_ME_QUERY_KEY });
        return;
      }

      setHasToken(Boolean(getAuthToken()));
      if (eventUser) {
        queryClient.setQueryData<AuthUser | null>(AUTH_ME_QUERY_KEY, eventUser);
      } else if (getAuthToken()) {
        void queryClient.invalidateQueries({ queryKey: AUTH_ME_QUERY_KEY });
      }
    });
    return () => sub.unsubscribe();
  }, [queryClient]);

  const user: AuthUser | null = hasToken ? (meQuery.data ?? null) : null;

  const refreshUser = useCallback(async () => {
    if (!getAuthToken()) {
      setHasToken(false);
      queryClient.setQueryData<AuthUser | null>(AUTH_ME_QUERY_KEY, null);
      return;
    }
    setHasToken(true);
    try {
      const me = await fetchCurrentUser(true);
      queryClient.setQueryData<AuthUser | null>(AUTH_ME_QUERY_KEY, me);
    } catch {
      queryClient.setQueryData<AuthUser | null>(AUTH_ME_QUERY_KEY, null);
    }
  }, [queryClient]);

  const setupPin = useCallback(
    async (pin: string, password?: string) => {
      await authService.setupPin(pin, password);
      if (!getAuthToken()) {
        setDemoPinReady(true);
      } else {
        const updated = user ? { ...user, has_quick_pin: true } : null;
        setCachedAuthUser(updated);
        queryClient.setQueryData<AuthUser | null>(AUTH_ME_QUERY_KEY, updated);
        await refreshUser();
      }
    },
    [queryClient, refreshUser, user],
  );

  const verifyPin = useCallback(async (pin: string) => {
    const res = await authService.verifyPin(pin);
    return res.verified;
  }, []);

  const logout = useCallback(async () => {
    await authService.logout();
    setHasToken(false);
    queryClient.setQueryData<AuthUser | null>(AUTH_ME_QUERY_KEY, null);
    queryClient.removeQueries({ queryKey: AUTH_ME_QUERY_KEY });
  }, [queryClient]);

  const isDemo = !hasToken;
  const loading = hasToken && meQuery.isFetching && !meQuery.data;

  const value = useMemo<AuthContextValue>(
    () => ({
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
