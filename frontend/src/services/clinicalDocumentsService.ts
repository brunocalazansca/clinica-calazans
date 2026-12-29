import { api, isDemoSession, type ApiEnvelope } from "./api";
import { clinicalDemoStore } from "./clinicalDemoStore";
import {
  CLINIC_IDENTITY,
  type ClinicalDocumentPdfSettings,
  type ClinicalDocumentType,
} from "@/lib/clinic-identity";

export type { ClinicalDocumentPdfSettings, ClinicalDocumentType };

export interface ClinicalDocumentItem {
  id: string;
  visit_id: string | null;
  patient_id: string;
  patient_name: string | null;
  doctor_id: string;
  doctor_name: string | null;
  doctor_crm?: string | null;
  doctor_specialty?: string | null;
  type: ClinicalDocumentType;
  title: string;
  content: string;
  pdf_settings?: ClinicalDocumentPdfSettings | null;
  issued_at: string | null;
  created_by: number | null;
  created_by_name?: string | null;
  created_at: string;
  updated_at: string;
}

export interface ClinicalDocumentPdfPayload {
  document: {
    id: string;
    type: ClinicalDocumentType;
    title: string;
    content: string;
    issued_at: string | null;
    pdf_settings?: ClinicalDocumentPdfSettings;
  };
  clinic: {
    name: string;
    subtitle: string;
    phone: string;
    phones?: string;
    address?: string;
    city_uf?: string;
  };
  patient: {
    id?: string | null;
    full_name?: string | null;
    cpf?: string | null;
    birth_date?: string | null;
    username?: string | null;
  };
  doctor: {
    id?: string | null;
    full_name?: string | null;
    crm?: string | null;
    specialty?: string | null;
  };
}

export interface CreateClinicalDocumentPayload {
  visit_id?: string | null;
  patient_id: string;
  doctor_id: string;
  protocol_id?: string | null;
  type: ClinicalDocumentType;
  title?: string;
  content?: string;
  pdf_settings?: ClinicalDocumentPdfSettings;
  patient_name?: string;
  doctor_name?: string;
  doctor_crm?: string;
  doctor_specialty?: string;
}

export const clinicalDocumentsService = {
  async list(params?: {
    patient_id?: string;
    visit_id?: string;
    type?: string;
    q?: string;
  }): Promise<ClinicalDocumentItem[]> {
    if (isDemoSession()) {
      return [...clinicalDemoStore.documents].filter((d) => {
        if (params?.patient_id && d.patient_id !== params.patient_id) return false;
        if (params?.visit_id && d.visit_id !== params.visit_id) return false;
        if (params?.type && d.type !== params.type) return false;
        if (params?.q) {
          const term = params.q.toLowerCase();
          return (
            d.title.toLowerCase().includes(term) ||
            String(d.patient_name ?? "")
              .toLowerCase()
              .includes(term)
          );
        }
        return true;
      });
    }

    const { data } = await api.get<ApiEnvelope<ClinicalDocumentItem[]>>("/clinical-documents", {
      params,
    });
    return data.data;
  },

  async create(payload: CreateClinicalDocumentPayload): Promise<ClinicalDocumentItem> {
    if (isDemoSession()) {
      const protocol = payload.protocol_id
        ? clinicalDemoStore.protocols.find((p) => p.id === payload.protocol_id)
        : undefined;
      const now = new Date().toISOString();
      const created: ClinicalDocumentItem = {
        id: `doc-${Date.now()}`,
        visit_id: payload.visit_id ?? null,
        patient_id: payload.patient_id,
        patient_name: payload.patient_name ?? "Paciente",
        doctor_id: payload.doctor_id,
        doctor_name: payload.doctor_name ?? "Médico",
        doctor_crm: payload.doctor_crm ?? null,
        doctor_specialty: payload.doctor_specialty ?? null,
        type: payload.type,
        title: payload.title || protocol?.title || "Documento Clínico",
        content: payload.content || protocol?.content_template || "",
        pdf_settings: payload.pdf_settings ?? { paper: "a4", show_header: true, show_signature: true },
        issued_at: now,
        created_by: 1,
        created_by_name: payload.doctor_name ?? "Médico",
        created_at: now,
        updated_at: now,
      };
      clinicalDemoStore.documents.unshift(created);
      return created;
    }

    const { data } = await api.post<ApiEnvelope<ClinicalDocumentItem>>("/clinical-documents", {
      visit_id: payload.visit_id ?? null,
      patient_id: payload.patient_id,
      doctor_id: payload.doctor_id,
      protocol_id: payload.protocol_id ?? null,
      type: payload.type,
      title: payload.title,
      content: payload.content,
      pdf_settings: payload.pdf_settings,
    });
    return data.data;
  },

  async getPdfPayload(id: string): Promise<ClinicalDocumentPdfPayload> {
    if (isDemoSession()) {
      const doc = clinicalDemoStore.documents.find((d) => d.id === id);
      if (!doc) throw new Error("Documento não encontrado.");
      return {
        document: {
          id: doc.id,
          type: doc.type,
          title: doc.title,
          content: doc.content,
          issued_at: doc.issued_at,
          ...(doc.pdf_settings ? { pdf_settings: doc.pdf_settings } : {}),
        },
        clinic: {
          name: CLINIC_IDENTITY.name,
          subtitle: CLINIC_IDENTITY.subtitle,
          phone: CLINIC_IDENTITY.phone,
          phones: CLINIC_IDENTITY.phones,
          address: CLINIC_IDENTITY.address,
          city_uf: CLINIC_IDENTITY.cityUf,
        },
        patient: {
          id: doc.patient_id,
          full_name: doc.patient_name,
        },
        doctor: {
          id: doc.doctor_id,
          full_name: doc.doctor_name,
          crm: doc.doctor_crm ?? null,
          specialty: doc.doctor_specialty ?? null,
        },
      };
    }

    const { data } = await api.get<ApiEnvelope<ClinicalDocumentPdfPayload>>(
      `/clinical-documents/${id}/pdf-payload`,
    );
    return data.data;
  },

  async remove(id: string): Promise<void> {
    if (isDemoSession()) {
      const idx = clinicalDemoStore.documents.findIndex((d) => d.id === id);
      if (idx >= 0) clinicalDemoStore.documents.splice(idx, 1);
      return;
    }

    await api.delete<ApiEnvelope<null>>(`/clinical-documents/${id}`);
  },
};
