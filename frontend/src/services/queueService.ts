import { api, isDemoSession, type ApiEnvelope } from "./api";
import { clinicalDemoStore } from "./clinicalDemoStore";

export type ActiveQueueServiceType = "consulta" | "clinico" | "ultrassom" | "laboratorial";

/** Includes legacy read-only types (`endoscopia`, `colonoscopia`) for historical records. */
export type QueueServiceType = ActiveQueueServiceType | "endoscopia" | "colonoscopia";

export type QueuePriority = "normal" | "prioritario" | "urgente";

export type QueueStatus = "aguardando" | "chamado" | "em_atendimento" | "finalizado" | "ausente";

export interface QueueLinkedExamSummary {
  id: string;
  title: string;
  category: string;
  status: string;
  has_file: boolean;
}

export interface QueueEntryItem {
  id: string;
  patient_id: string;
  patient_name: string | null;
  patient_cpf?: string | null;
  doctor_id: string | null;
  doctor_name: string | null;
  doctor_specialty?: string | null;
  doctor_crm?: string | null;
  appointment_id: string | null;
  exam_result_id?: string | null;
  exam_result?: QueueLinkedExamSummary | null;
  visit_id?: string | null;
  service_type: QueueServiceType;
  priority: QueuePriority;
  status: QueueStatus;
  called_at: string | null;
  started_at: string | null;
  finished_at: string | null;
  notes: string | null;
  created_by: number | null;
  created_by_name?: string | null;
  created_at: string;
}

export interface QueueRemoveResult {
  id: string;
  removed_financial_count: number;
  removed_financial_total: number;
}

const PRIORITY_RANK: Record<QueuePriority, number> = {
  urgente: 1,
  prioritario: 2,
  normal: 3,
};

export const queueService = {
  async list(params?: {
    date?: string;
    status?: string;
    doctor_id?: string;
    service_type?: string;
    q?: string;
  }): Promise<QueueEntryItem[]> {
    if (isDemoSession()) {
      return [...clinicalDemoStore.queue]
        .filter((item) => {
          if (params?.status && item.status !== params.status) return false;
          if (params?.doctor_id && item.doctor_id !== params.doctor_id) return false;
          if (params?.service_type && item.service_type !== params.service_type) return false;
          if (
            params?.q &&
            !String(item.patient_name ?? "")
              .toLowerCase()
              .includes(params.q.toLowerCase())
          ) {
            return false;
          }
          return true;
        })
        .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
    }

    const { data } = await api.get<ApiEnvelope<QueueEntryItem[]>>("/queue", { params });
    return data.data;
  },

  async updateStatus(
    id: string,
    payload: { status: QueueStatus; priority?: QueuePriority; notes?: string | null },
  ): Promise<QueueEntryItem> {
    if (isDemoSession()) {
      const target = clinicalDemoStore.queue.find((item) => item.id === id);
      if (!target) throw new Error("Paciente não encontrado na fila.");
      const now = new Date().toISOString();
      target.status = payload.status;
      if (payload.priority) target.priority = payload.priority;
      if (payload.notes !== undefined) target.notes = payload.notes;
      if (payload.status === "chamado" && !target.called_at) target.called_at = now;
      if (payload.status === "em_atendimento") {
        target.called_at ??= now;
        target.started_at ??= now;
      }
      if (payload.status === "finalizado") {
        target.called_at ??= now;
        target.started_at ??= now;
        target.finished_at = now;
      }
      return { ...target };
    }

    const { data } = await api.patch<ApiEnvelope<QueueEntryItem>>(`/queue/${id}/status`, payload);
    return data.data;
  },

  async callNext(doctorId?: string, excludeLaboratorial = false): Promise<QueueEntryItem> {
    if (isDemoSession()) {
      const waiting = clinicalDemoStore.queue
        .filter(
          (item) =>
            item.status === "aguardando" &&
            (!doctorId || item.doctor_id === doctorId) &&
            (!excludeLaboratorial || item.service_type !== "laboratorial"),
        )
        .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority]);
      const next = waiting[0];
      if (!next) {
        throw new Error("Não há pacientes aguardando na fila.");
      }
      return this.updateStatus(next.id, { status: "chamado" });
    }

    const { data } = await api.post<ApiEnvelope<QueueEntryItem>>("/queue/call-next", {
      ...(doctorId ? { doctor_id: doctorId } : {}),
    });
    return data.data;
  },

  async remove(id: string): Promise<QueueRemoveResult> {
    if (isDemoSession()) {
      const idx = clinicalDemoStore.queue.findIndex((item) => item.id === id);
      if (idx === -1) throw new Error("Paciente não encontrado na fila.");
      clinicalDemoStore.queue.splice(idx, 1);
      return {
        id,
        removed_financial_count: 0,
        removed_financial_total: 0,
      };
    }

    const { data } = await api.delete<ApiEnvelope<QueueRemoveResult>>(`/queue/${id}`);
    return data.data;
  },
};
