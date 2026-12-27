import { today } from "@/lib/clinic";
import { demoData } from "@/lib/clinic-demo";
import { api, isDemoSession, type ApiEnvelope } from "./api";
import { clinicalDemoStore } from "./clinicalDemoStore";
import type { ClinicalDocumentItem } from "./clinicalDocumentsService";

export type ClinicalVisitStatus = "rascunho" | "finalizado" | "em_revisao";

export interface ClinicalVisitItem {
  id: string;
  patient_id: string;
  patient_name: string | null;
  doctor_id: string;
  doctor_name: string | null;
  doctor_crm?: string | null;
  queue_entry_id: string | null;
  visit_date: string;
  chief_complaint: string | null;
  anamnesis: string | null;
  physical_exam: string | null;
  diagnosis: string | null;
  conduct: string | null;
  status: ClinicalVisitStatus;
  documents_count?: number;
  created_at: string;
  updated_at: string;
}

export interface PatientClinicalHistory {
  patient: {
    id: string;
    full_name: string;
    cpf?: string | null;
    birth_date?: string | null;
    phone?: string | null;
  };
  visits: ClinicalVisitItem[];
  documents: ClinicalDocumentItem[];
  exams: Array<{
    id: string;
    title: string;
    category: string;
    exam_date: string;
    status: string;
    has_file?: boolean;
    doctor_id?: string | null;
    doctor_name?: string | null;
  }>;
}

export interface SaveVisitPayload {
  patient_id: string;
  doctor_id: string;
  queue_entry_id?: string | null;
  visit_date?: string;
  chief_complaint?: string | null;
  anamnesis?: string | null;
  physical_exam?: string | null;
  diagnosis?: string | null;
  conduct?: string | null;
  status?: ClinicalVisitStatus;
  patient_name?: string;
  doctor_name?: string;
  doctor_crm?: string;
}

export const visitsService = {
  async list(params?: {
    patient_id?: string;
    doctor_id?: string;
    status?: string;
    q?: string;
  }): Promise<ClinicalVisitItem[]> {
    if (isDemoSession()) {
      return [...clinicalDemoStore.visits].filter((v) => {
        if (params?.patient_id && v.patient_id !== params.patient_id) return false;
        if (params?.doctor_id && v.doctor_id !== params.doctor_id) return false;
        if (params?.status && v.status !== params.status) return false;
        if (params?.q) {
          const term = params.q.toLowerCase();
          return (
            String(v.patient_name ?? "")
              .toLowerCase()
              .includes(term) ||
            String(v.diagnosis ?? "")
              .toLowerCase()
              .includes(term) ||
            String(v.chief_complaint ?? "")
              .toLowerCase()
              .includes(term)
          );
        }
        return true;
      });
    }

    const { data } = await api.get<ApiEnvelope<ClinicalVisitItem[]>>("/visits", { params });
    return data.data;
  },

  async create(payload: SaveVisitPayload): Promise<ClinicalVisitItem> {
    if (isDemoSession()) {
      const now = new Date().toISOString();
      const created: ClinicalVisitItem = {
        id: `vis-${Date.now()}`,
        patient_id: payload.patient_id,
        patient_name: payload.patient_name ?? "Paciente",
        doctor_id: payload.doctor_id,
        doctor_name: payload.doctor_name ?? "Médico",
        doctor_crm: payload.doctor_crm ?? null,
        queue_entry_id: payload.queue_entry_id ?? null,
        visit_date: payload.visit_date ?? today(),
        chief_complaint: payload.chief_complaint ?? null,
        anamnesis: payload.anamnesis ?? null,
        physical_exam: payload.physical_exam ?? null,
        diagnosis: payload.diagnosis ?? null,
        conduct: payload.conduct ?? null,
        status: payload.status ?? "rascunho",
        documents_count: 0,
        created_at: now,
        updated_at: now,
      };
      clinicalDemoStore.visits.unshift(created);
      if (payload.queue_entry_id) {
        const entry = clinicalDemoStore.queue.find((q) => q.id === payload.queue_entry_id);
        if (entry) {
          entry.visit_id = created.id;
          entry.status = created.status === "finalizado" ? "finalizado" : "em_atendimento";
          entry.started_at ??= now;
          if (created.status === "finalizado") entry.finished_at = now;
        }
      }
      return created;
    }

    const { data } = await api.post<ApiEnvelope<ClinicalVisitItem>>("/visits", {
      patient_id: payload.patient_id,
      doctor_id: payload.doctor_id,
      queue_entry_id: payload.queue_entry_id ?? null,
      visit_date: payload.visit_date ?? today(),
      chief_complaint: payload.chief_complaint ?? null,
      anamnesis: payload.anamnesis ?? null,
      physical_exam: payload.physical_exam ?? null,
      diagnosis: payload.diagnosis ?? null,
      conduct: payload.conduct ?? null,
      status: payload.status ?? "rascunho",
    });
    return data.data;
  },

  async update(id: string, payload: Partial<SaveVisitPayload>): Promise<ClinicalVisitItem> {
    if (isDemoSession()) {
      const target = clinicalDemoStore.visits.find((v) => v.id === id);
      if (!target) throw new Error("Prontuário não encontrado.");
      if (target.status === "finalizado") {
        throw new Error(
          "Atendimentos finalizados exigem retificação auditada no módulo de Revisões e Correções.",
        );
      }
      Object.assign(target, {
        ...payload,
        updated_at: new Date().toISOString(),
      });
      if (payload.status === "finalizado" && target.queue_entry_id) {
        const entry = clinicalDemoStore.queue.find((q) => q.id === target.queue_entry_id);
        if (entry) {
          entry.status = "finalizado";
          entry.finished_at = new Date().toISOString();
        }
      }
      return { ...target };
    }

    const { data } = await api.put<ApiEnvelope<ClinicalVisitItem>>(`/visits/${id}`, payload);
    return data.data;
  },

  async remove(id: string): Promise<void> {
    if (isDemoSession()) {
      const idx = clinicalDemoStore.visits.findIndex((v) => v.id === id);
      if (idx >= 0) {
        if (clinicalDemoStore.visits[idx]?.status === "finalizado") {
          throw new Error("Não é permitido excluir um prontuário já finalizado.");
        }
        clinicalDemoStore.visits.splice(idx, 1);
      }
      return;
    }

    await api.delete(`/visits/${id}`);
  },

  async getPatientHistory(patientId: string): Promise<PatientClinicalHistory> {
    if (isDemoSession()) {
      const base = demoData();
      const pat = base.rows.patients.find((p) => p.id === patientId);
      const visits = clinicalDemoStore.visits.filter((v) => v.patient_id === patientId);
      const documents = clinicalDemoStore.documents.filter((d) => d.patient_id === patientId);
      const exams = base.rows.exam_results
        .filter((e) => e["patient_id"] === patientId)
        .map((e) => ({
          id: e.id,
          title: String(e["title"] ?? "Exame"),
          category: String(e["category"] ?? "Laboratorial"),
          exam_date: String(e["exam_date"] ?? today()),
          status: String(e["status"] ?? "Disponível"),
          has_file: Boolean(e["has_file"] || e["file_path"]),
          doctor_id: e["doctor_id"] ? String(e["doctor_id"]) : null,
          doctor_name:
            String(
              base.rows.doctors.find((d) => d.id === e["doctor_id"])?.["full_name"] ??
                "Corpo clínico",
            ),
        }));

      return {
        patient: {
          id: patientId,
          full_name: String(pat?.["full_name"] ?? "Paciente"),
          cpf: pat?.["cpf"] ? String(pat["cpf"]) : null,
          birth_date: pat?.["birth_date"] ? String(pat["birth_date"]) : null,
          phone: pat?.["phone"] ? String(pat["phone"]) : null,
        },
        visits,
        documents,
        exams,
      };
    }

    const { data } = await api.get<ApiEnvelope<PatientClinicalHistory>>(
      `/patients/${patientId}/clinical-history`,
    );
    return data.data;
  },
};
