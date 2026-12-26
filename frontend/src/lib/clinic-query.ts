import {
  queryOptions,
  useQuery,
  useSuspenseQuery,
  type QueryClient,
} from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import {
  getAuthToken,
  getClinicData,
  getDashboardData,
  getLookupTable,
} from "@/lib/api";
import { today, type ClinicData, type Row, type Table } from "@/lib/clinic";

export function requireAuth() {
  if (typeof window !== "undefined" && !getAuthToken()) {
    throw redirect({ to: "/login" });
  }
}

export const clinicQuery = queryOptions({
  queryKey: ["clinic"],
  queryFn: () => getClinicData(),
  staleTime: Infinity,
  gcTime: Infinity,
});

export function dashboardQuery(day: string = today()) {
  return queryOptions({
    queryKey: ["dashboard", day],
    queryFn: () => getDashboardData(day),
    staleTime: 5 * 60 * 1000,
  });
}

export function lookupTableQuery(table: Table) {
  return queryOptions({
    queryKey: ["lookup", table],
    queryFn: () => getLookupTable(table),
    staleTime: 10 * 60 * 1000,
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
    default:
      break;
  }
}

type TableName = "patients" | "doctors" | "employees";

export function resolveName(data: ClinicData, table: TableName, id: unknown) {
  return data.rows[table].find((r) => r.id === id)?.["full_name"] ?? "Não vinculado";
}
