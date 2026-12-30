export type UserRole = "admin" | "recepcao" | "medico" | "paciente";

export type ModuleKey =
  | "dashboard"
  | "agenda"
  | "pacientes"
  | "resultados"
  | "medicos"
  | "horarios"
  | "queue"
  | "visits"
  | "clinical-documents"
  | "reviews"
  | "medications"
  | "financeiro"
  | "caixa"
  | "procedimentos"
  | "vales"
  | "funcionarios"
  | "ponto"
  | "horas"
  | "folgas"
  | "portal"
  | "usuarios";

export type CapabilityKey =
  | "canAccessDashboard"
  | "canManageUsers"
  | "canManageEmployees"
  | "canEditCatalog"
  | "canEditDoctorsAndSchedules"
  | "canAdjustTimeTracking"
  | "canApproveDayOff"
  | "canApproveSalaryAdvance"
  | "canDeleteRecords"
  | "canCreateClinicalDocument"
  | "canViewClinicalDocuments"
  | "canAccessClinicalHistory"
  | "canEditClinicalVisits"
  | "canOpenVisitFromQueue"
  | "canCallLaboratorialFromQueue"
  | "canRemoveFromQueue"
  | "canRequestReview"
  | "canPreviewPatientPortal";

export interface RolePermissionConfig {
  defaultPath: string;
  defaultTarget:
    | { to: "/" }
    | { to: "/$module"; params: { module: "agenda" | "portal" } };
  allowedModules: ReadonlyArray<ModuleKey>;
  writableModules: ReadonlyArray<ModuleKey>;
  capabilities: Record<CapabilityKey, boolean>;
}

const ALL_MODULES: ReadonlyArray<ModuleKey> = [
  "dashboard",
  "agenda",
  "pacientes",
  "resultados",
  "medicos",
  "horarios",
  "queue",
  "visits",
  "clinical-documents",
  "reviews",
  "medications",
  "financeiro",
  "caixa",
  "procedimentos",
  "vales",
  "funcionarios",
  "ponto",
  "horas",
  "folgas",
  "portal",
  "usuarios",
];

export const ROLE_PERMISSIONS: Record<UserRole, RolePermissionConfig> = {
  admin: {
    defaultPath: "/",
    defaultTarget: { to: "/" },
    allowedModules: ALL_MODULES,
    writableModules: ALL_MODULES.filter(
      (m) => m !== "horas" && m !== "portal" && m !== "visits" && m !== "clinical-documents",
    ),
    capabilities: {
      canAccessDashboard: true,
      canManageUsers: true,
      canManageEmployees: true,
      canEditCatalog: true,
      canEditDoctorsAndSchedules: true,
      canAdjustTimeTracking: true,
      canApproveDayOff: true,
      canApproveSalaryAdvance: true,
      canDeleteRecords: true,
      canCreateClinicalDocument: false,
      canViewClinicalDocuments: true,
      canAccessClinicalHistory: true,
      canEditClinicalVisits: false,
      canOpenVisitFromQueue: true,
      canCallLaboratorialFromQueue: false,
      canRemoveFromQueue: true,
      canRequestReview: true,
      canPreviewPatientPortal: true,
    },
  },
  recepcao: {
    defaultPath: "/",
    defaultTarget: { to: "/" },
    allowedModules: [
      "dashboard",
      "agenda",
      "pacientes",
      "resultados",
      "medicos",
      "horarios",
      "queue",
      "visits",
      "clinical-documents",
      "medications",
      "financeiro",
      "caixa",
      "procedimentos",
      "vales",
      "ponto",
      "horas",
      "folgas",
      "portal",
    ],
    writableModules: [
      "agenda",
      "pacientes",
      "resultados",
      "queue",
      "medications",
      "financeiro",
      "caixa",
      "folgas",
      "vales",
    ],
    capabilities: {
      canAccessDashboard: true,
      canManageUsers: false,
      canManageEmployees: false,
      canEditCatalog: false,
      canEditDoctorsAndSchedules: false,
      canAdjustTimeTracking: false,
      canApproveDayOff: false,
      canApproveSalaryAdvance: false,
      canDeleteRecords: false,
      canCreateClinicalDocument: false,
      canViewClinicalDocuments: true,
      canAccessClinicalHistory: true,
      canEditClinicalVisits: false,
      canOpenVisitFromQueue: false,
      canCallLaboratorialFromQueue: true,
      canRemoveFromQueue: true,
      canRequestReview: false,
      canPreviewPatientPortal: true,
    },
  },
  medico: {
    defaultPath: "/agenda",
    defaultTarget: { to: "/$module", params: { module: "agenda" } },
    allowedModules: [
      "agenda",
      "pacientes",
      "resultados",
      "medicos",
      "horarios",
      "queue",
      "visits",
      "clinical-documents",
      "reviews",
      "medications",
    ],
    writableModules: [
      "queue",
      "visits",
      "clinical-documents",
      "reviews",
      "medications",
    ],
    capabilities: {
      canAccessDashboard: false,
      canManageUsers: false,
      canManageEmployees: false,
      canEditCatalog: false,
      canEditDoctorsAndSchedules: false,
      canAdjustTimeTracking: false,
      canApproveDayOff: false,
      canApproveSalaryAdvance: false,
      canDeleteRecords: false,
      canCreateClinicalDocument: true,
      canViewClinicalDocuments: true,
      canAccessClinicalHistory: true,
      canEditClinicalVisits: true,
      canOpenVisitFromQueue: true,
      canCallLaboratorialFromQueue: false,
      canRemoveFromQueue: false,
      canRequestReview: true,
      canPreviewPatientPortal: false,
    },
  },
  paciente: {
    defaultPath: "/portal",
    defaultTarget: { to: "/$module", params: { module: "portal" } },
    allowedModules: ["portal", "agenda"],
    writableModules: ["agenda"],
    capabilities: {
      canAccessDashboard: false,
      canManageUsers: false,
      canManageEmployees: false,
      canEditCatalog: false,
      canEditDoctorsAndSchedules: false,
      canAdjustTimeTracking: false,
      canApproveDayOff: false,
      canApproveSalaryAdvance: false,
      canDeleteRecords: false,
      canCreateClinicalDocument: false,
      canViewClinicalDocuments: false,
      canAccessClinicalHistory: false,
      canEditClinicalVisits: false,
      canOpenVisitFromQueue: false,
      canCallLaboratorialFromQueue: false,
      canRemoveFromQueue: false,
      canRequestReview: false,
      canPreviewPatientPortal: false,
    },
  },
};

export const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Administrador",
  recepcao: "Técnico(a) de Laboratório",
  medico: "Médico",
  paciente: "Paciente",
};

export function getRoleLabel(role: string | null | undefined): string {
  if (!role) return "—";
  if (role in ROLE_LABELS) return ROLE_LABELS[role as UserRole];
  return role.charAt(0).toUpperCase() + role.slice(1);
}

export function normalizeRole(role: string | null | undefined): UserRole {
  if (role === "admin" || role === "recepcao" || role === "medico" || role === "paciente") {
    return role;
  }
  return "paciente";
}

export function getRoleConfig(role: string | null | undefined): RolePermissionConfig {
  return ROLE_PERMISSIONS[normalizeRole(role)];
}

export function canAccessModule(slug: string, role: string | null | undefined): boolean {
  const config = getRoleConfig(role);
  return config.allowedModules.includes(slug as ModuleKey);
}

export function canWriteModule(slug: string, role: string | null | undefined): boolean {
  const config = getRoleConfig(role);
  return config.writableModules.includes(slug as ModuleKey);
}

export function hasCapability(
  role: string | null | undefined,
  capability: CapabilityKey,
): boolean {
  return getRoleConfig(role).capabilities[capability];
}

export function getDefaultRouteTarget(role: string | null | undefined) {
  return getRoleConfig(role).defaultTarget;
}
