import { queryOptions, useSuspenseQuery } from "@tanstack/react-query";
import { redirect } from "@tanstack/react-router";
import { getAuthToken, getClinicData } from "@/lib/api";
import type { ClinicData } from "@/lib/clinic";

export function requireAuth() {
  if (typeof window !== "undefined" && !getAuthToken()) {
    throw redirect({ to: "/login" });
  }
}

export const clinicQuery = queryOptions({
  queryKey: ["clinic"],
  queryFn: () => getClinicData(),
  staleTime: 30_000,
});

export function useClinic() {
  return useSuspenseQuery(clinicQuery).data;
}

type TableName = "patients" | "doctors" | "employees";

export function resolveName(data: ClinicData, table: TableName, id: unknown) {
  return data.rows[table].find((r) => r.id === id)?.["full_name"] ?? "Não vinculado";
}
