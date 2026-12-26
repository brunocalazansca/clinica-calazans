import { api, isDemoSession, type ApiEnvelope } from "./api";
import { clinicalDemoStore } from "./clinicalDemoStore";

export type ProtocolCategory =
  | "consulta"
  | "ultrassom"
  | "endoscopia"
  | "colonoscopia"
  | "receituario"
  | "atestado";

export interface ClinicalProtocolItem {
  id: string;
  title: string;
  category: ProtocolCategory;
  specialty: string | null;
  content_template: string;
  active: boolean;
  created_by: number | null;
  created_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface SaveProtocolPayload {
  title: string;
  category: ProtocolCategory;
  specialty?: string | null;
  content_template: string;
  active?: boolean;
}

export const protocolsService = {
  async list(params?: {
    category?: string;
    active?: boolean;
    q?: string;
  }): Promise<ClinicalProtocolItem[]> {
    if (isDemoSession()) {
      return [...clinicalDemoStore.protocols].filter((p) => {
        if (params?.category && p.category !== params.category) return false;
        if (params?.active !== undefined && p.active !== params.active) return false;
        if (params?.q) {
          const term = params.q.toLowerCase();
          return (
            p.title.toLowerCase().includes(term) ||
            String(p.specialty ?? "")
              .toLowerCase()
              .includes(term) ||
            p.content_template.toLowerCase().includes(term)
          );
        }
        return true;
      });
    }

    const { data } = await api.get<ApiEnvelope<ClinicalProtocolItem[]>>("/protocols", { params });
    return data.data;
  },

  async create(payload: SaveProtocolPayload): Promise<ClinicalProtocolItem> {
    if (isDemoSession()) {
      const now = new Date().toISOString();
      const created: ClinicalProtocolItem = {
        id: `prot-${Date.now()}`,
        title: payload.title,
        category: payload.category,
        specialty: payload.specialty ?? null,
        content_template: payload.content_template,
        active: payload.active ?? true,
        created_by: 1,
        created_by_name: "Equipe Calazans",
        created_at: now,
        updated_at: now,
      };
      clinicalDemoStore.protocols.unshift(created);
      return created;
    }

    const { data } = await api.post<ApiEnvelope<ClinicalProtocolItem>>("/protocols", payload);
    return data.data;
  },

  async update(id: string, payload: Partial<SaveProtocolPayload>): Promise<ClinicalProtocolItem> {
    if (isDemoSession()) {
      const target = clinicalDemoStore.protocols.find((p) => p.id === id);
      if (!target) throw new Error("Protocolo não encontrado.");
      Object.assign(target, { ...payload, updated_at: new Date().toISOString() });
      return { ...target };
    }

    const { data } = await api.put<ApiEnvelope<ClinicalProtocolItem>>(`/protocols/${id}`, payload);
    return data.data;
  },

  async remove(id: string): Promise<void> {
    if (isDemoSession()) {
      const idx = clinicalDemoStore.protocols.findIndex((p) => p.id === id);
      if (idx >= 0) clinicalDemoStore.protocols.splice(idx, 1);
      return;
    }

    await api.delete(`/protocols/${id}`);
  },
};
