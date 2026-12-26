import { api, isDemoSession, type ApiEnvelope } from "./api";
import { clinicalDemoStore } from "./clinicalDemoStore";

export type QueueServiceType =
  | "consulta"
  | "ultrassom"
  | "endoscopia"
  | "colonoscopia"
  | "laboratorial";

export type QueuePriority = "normal" | "prioritario" | "urgente";

export type QueueStatus = "aguardando" | "chamado" | "em_atendimento" | "finalizado" | "ausente";

export interface QueueEntryItem {
  id: string;
  patient_id: string;
  patient_name: string | null;
  patient_cpf?: string | null;
  doctor_id: string;
  doctor_name: string | null;
  doctor_specialty?: string | null;
  appointment_id: string | null;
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

export interface CreateQueueEntryPayload {
  patient_id: string;
  doctor_id: string;
  appointment_id?: string | null;
  service_type: QueueServiceType;
  priority?: QueuePriority;
  notes?: string | null;
  patient_name?: string;
  doctor_name?: string;
  doctor_specialty?: string;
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

  async enqueue(payload: CreateQueueEntryPayload): Promise<QueueEntryItem> {
    if (isDemoSession()) {
      const created: QueueEntryItem = {
        id: `q-${Date.now()}`,
        patient_id: payload.patient_id,
        patient_name: payload.patient_name ?? "Paciente",
        doctor_id: payload.doctor_id,
        doctor_name: payload.doctor_name ?? "Médico",
        doctor_specialty: payload.doctor_specialty ?? null,
        appointment_id: payload.appointment_id ?? null,
        visit_id: null,
        service_type: payload.service_type,
        priority: payload.priority ?? "normal",
        status: "aguardando",
        called_at: null,
        started_at: null,
        finished_at: null,
        notes: payload.notes ?? null,
        created_by: 1,
        created_by_name: "Recepção",
        created_at: new Date().toISOString(),
      };
      clinicalDemoStore.queue.unshift(created);
      return created;
    }

    const { data } = await api.post<ApiEnvelope<QueueEntryItem>>("/queue", {
      patient_id: payload.patient_id,
      doctor_id: payload.doctor_id,
      appointment_id: payload.appointment_id ?? null,
      service_type: payload.service_type,
      priority: payload.priority ?? "normal",
      notes: payload.notes ?? null,
    });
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

  async callNext(doctorId?: string): Promise<QueueEntryItem> {
    if (isDemoSession()) {
      const waiting = clinicalDemoStore.queue
        .filter((item) => item.status === "aguardando" && (!doctorId || item.doctor_id === doctorId))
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
};
