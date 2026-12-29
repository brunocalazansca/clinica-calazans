import {
  queryOptions,
  useQuery,
  useSuspenseQuery,
  type QueryClient,
} from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { toast } from "sonner";
import {
  getAuthToken,
  getClinicData,
  getDashboardData,
  getLookupTable,
} from "@/lib/api";
import { today, type ClinicData, type Row, type Table } from "@/lib/clinic";
import { canAccessModule, getDefaultRouteTarget } from "@/lib/permissions";

export function requireAuth() {
  if (typeof window !== "undefined" && !getAuthToken()) {
    throw redirect({ to: "/login" });
  }
}

/**
 * Loader guard that enforces RBAC for a route/module and redirects unauthorized roles
 * to their default landing route with a discreet toast.
 */
export async function enforceModuleAccess(
  queryClient: QueryClient,
  moduleSlug: string,
): Promise<ClinicData> {
  const data = await queryClient.ensureQueryData(clinicQuery);
  if (data.needsOnboarding) {
    throw redirect({ to: "/complete-registration", replace: true });
  }
  if (!canAccessModule(moduleSlug, data.role)) {
    if (typeof window !== "undefined") {
      toast.warning("Acesso restrito para o seu perfil.");
    }
    throw redirect({
      ...getDefaultRouteTarget(data.role),
      replace: true,
    });
  }
  return data;
}

export const clinicQuery = queryOptions({
  queryKey: ["clinic"],
  queryFn: () => getClinicData(),
  staleTime: Infinity,
  gcTime: Infinity,
});

export const STATIC_CATALOG_STALE_TIME = 1000 * 60 * 10;

export function dashboardQuery(day: string = today()) {
  return queryOptions({
    queryKey: ["dashboard", day],
    queryFn: () => getDashboardData(day),
    staleTime: 1000 * 60 * 2,
  });
}

export function lookupTableQuery(table: Table) {
  return queryOptions({
    queryKey: ["lookup", table],
    queryFn: () => getLookupTable(table),
    staleTime: STATIC_CATALOG_STALE_TIME,
  });
}

export function useClinic() {
  return useSuspenseQuery(clinicQuery).data;
}

export function useLookupTable(table: Table, enabled = true): Row[] {
  const clinic = useClinic();
  const q = useQuery({
    ...lookupTableQuery(table),
    enabled: enabled && !clinic.demo,
  });
  return clinic.demo ? clinic.rows[table] : (q.data ?? []);
}

/**
 * Optimistically inserts or updates a saved row inside the `["lookup", table]` cache
 * (if already cached) so newly created catalog items, patients, doctors or employees
 * are immediately selectable in other forms even before background revalidation completes.
 */
export function upsertLookupTableRow(queryClient: QueryClient, table: Table, row: Row) {
  queryClient.setQueryData<Row[]>(["lookup", table], (current) => {
    if (!current) return current;
    const exists = current.some((item) => item.id === row.id);
    const next = exists
      ? current.map((item) => (item.id === row.id ? { ...item, ...row } : item))
      : [...current, row];
    if (table === "exam_catalog") {
      return [...next].sort((a, b) =>
        String(a["name"] ?? "").localeCompare(String(b["name"] ?? ""), "pt-BR"),
      );
    }
    return next;
  });
}

/**
 * Targeted cache invalidation: invalidates ONLY the query keys affected by a mutation on `table`.
 * Never invalidates `["clinic"]` (session) or unrelated modules.
 */
export function invalidateClinicTable(queryClient: QueryClient, table: Table) {
  void queryClient.invalidateQueries({ queryKey: ["records", table] });
  void queryClient.invalidateQueries({ queryKey: ["lookup", table] });
  void queryClient.invalidateQueries({ queryKey: ["reference", table] });

  switch (table) {
    case "financial_transactions":
      void queryClient.invalidateQueries({ queryKey: ["metrics", "finance"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      break;
    case "cash_closings":
      void queryClient.invalidateQueries({ queryKey: ["metrics", "finance"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      break;
    case "exam_catalog":
      void queryClient.invalidateQueries({ queryKey: ["metrics", "finance"] });
      break;
    case "exam_results":
      void queryClient.invalidateQueries({ queryKey: ["exams"] });
      void queryClient.invalidateQueries({ queryKey: ["finance"] });
      void queryClient.invalidateQueries({ queryKey: ["records", "financial_transactions"] });
      void queryClient.invalidateQueries({ queryKey: ["metrics", "finance"] });
      void queryClient.invalidateQueries({ queryKey: ["queue"] });
      void queryClient.invalidateQueries({ queryKey: ["clinical-queue"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      break;
    case "appointments":
      void queryClient.invalidateQueries({ queryKey: ["slots"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      break;
    case "doctor_schedules":
      void queryClient.invalidateQueries({ queryKey: ["slots"] });
      void queryClient.invalidateQueries({ queryKey: ["coverage"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      break;
    case "doctors":
      void queryClient.invalidateQueries({ queryKey: ["slots"] });
      break;
    case "time_entries":
      void queryClient.invalidateQueries({ queryKey: ["metrics", "balances"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      break;
    case "employee_days_off":
      void queryClient.invalidateQueries({ queryKey: ["coverage"] });
      void queryClient.invalidateQueries({ queryKey: ["metrics", "balances"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      break;
    case "employees":
      void queryClient.invalidateQueries({ queryKey: ["coverage"] });
      void queryClient.invalidateQueries({ queryKey: ["metrics", "balances"] });
      void queryClient.invalidateQueries({ queryKey: ["metrics", "advances"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      break;
    case "salary_advances":
      void queryClient.invalidateQueries({ queryKey: ["metrics", "advances"] });
      void queryClient.invalidateQueries({ queryKey: ["dashboard"] });
      break;
    case "user_roles":
    case "profiles":
      void queryClient.invalidateQueries({ queryKey: ["records", "user_roles"] });
      void queryClient.invalidateQueries({ queryKey: ["lookup", "user_roles"] });
      void queryClient.invalidateQueries({ queryKey: ["lookup", "profiles"] });
      void queryClient.invalidateQueries({ queryKey: ["reference", "profiles"] });
      break;
    default:
      break;
  }
}

type TableName = "patients" | "doctors" | "employees";

export function resolveName(data: ClinicData, table: TableName, id: unknown) {
  return data.rows[table].find((r) => r.id === id)?.["full_name"] ?? "Não vinculado";
}
