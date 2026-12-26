import { api, isDemoSession, type ApiEnvelope } from "./api";
import { clinicalDemoStore } from "./clinicalDemoStore";

export type ReviewStatus = "pendente" | "aprovado" | "correcao_solicitada";

export interface DocumentReviewItem {
  id: string;
  reviewable_type: "visit" | "document" | string;
  reviewable_id: string;
  reviewable_label?: string | null;
  reviewer_id: number | null;
  reviewer_name?: string | null;
  status: ReviewStatus;
  comments: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface RecordCorrectionItem {
  id: string;
  correctable_type: "visit" | "document" | string;
  correctable_id: string;
  correctable_label?: string | null;
  requested_by: number;
  requested_by_name?: string | null;
  reason: string;
  previous_snapshot: Record<string, unknown>;
  new_snapshot: Record<string, unknown>;
  applied_by: number | null;
  applied_by_name?: string | null;
  applied_at: string | null;
  created_at: string;
}

export const reviewsService = {
  async listReviews(params?: { status?: string; reviewable_type?: string }): Promise<DocumentReviewItem[]> {
    if (isDemoSession()) {
      return [...clinicalDemoStore.reviews].filter((r) => {
        if (params?.status && r.status !== params.status) return false;
        if (params?.reviewable_type && r.reviewable_type !== params.reviewable_type) return false;
        return true;
      });
    }

    const { data } = await api.get<ApiEnvelope<DocumentReviewItem[]>>("/reviews", { params });
    return data.data;
  },

  async createReview(payload: {
    reviewable_type: "visit" | "document";
    reviewable_id: string;
    comments?: string;
    label?: string;
  }): Promise<DocumentReviewItem> {
    if (isDemoSession()) {
      const created: DocumentReviewItem = {
        id: `rev-${Date.now()}`,
        reviewable_type: payload.reviewable_type,
        reviewable_id: payload.reviewable_id,
        reviewable_label: payload.label ?? payload.reviewable_id,
        reviewer_id: 1,
        reviewer_name: "Equipe Calazans",
        status: "pendente",
        comments: payload.comments ?? null,
        reviewed_at: null,
        created_at: new Date().toISOString(),
      };
      clinicalDemoStore.reviews.unshift(created);
      return created;
    }

    const { data } = await api.post<ApiEnvelope<DocumentReviewItem>>("/reviews", payload);
    return data.data;
  },

  async decideReview(
    id: string,
    payload: { status: ReviewStatus; comments?: string },
  ): Promise<DocumentReviewItem> {
    if (isDemoSession()) {
      const target = clinicalDemoStore.reviews.find((r) => r.id === id);
      if (!target) throw new Error("Revisão não encontrada.");
      target.status = payload.status;
      if (payload.comments !== undefined) target.comments = payload.comments;
      target.reviewed_at = new Date().toISOString();
      if (target.reviewable_type === "visit" && payload.status === "correcao_solicitada") {
        const visit = clinicalDemoStore.visits.find((v) => v.id === target.reviewable_id);
        if (visit) visit.status = "em_revisao";
      }
      return { ...target };
    }

    const { data } = await api.patch<ApiEnvelope<DocumentReviewItem>>(`/reviews/${id}/decide`, payload);
    return data.data;
  },

  async listCorrections(params?: { correctable_type?: string }): Promise<RecordCorrectionItem[]> {
    if (isDemoSession()) {
      return [...clinicalDemoStore.corrections].filter((c) => {
        if (params?.correctable_type && c.correctable_type !== params.correctable_type) return false;
        return true;
      });
    }

    const { data } = await api.get<ApiEnvelope<RecordCorrectionItem[]>>("/corrections", { params });
    return data.data;
  },

  async createCorrection(payload: {
    correctable_type: "visit" | "document";
    correctable_id: string;
    reason: string;
    changes: Record<string, unknown>;
    apply_immediately?: boolean;
  }): Promise<RecordCorrectionItem> {
    if (isDemoSession()) {
      const now = new Date().toISOString();
      let previousSnapshot: Record<string, unknown> = {};
      let label = payload.correctable_id;

      if (payload.correctable_type === "visit") {
        const visit = clinicalDemoStore.visits.find((v) => v.id === payload.correctable_id);
        if (!visit) throw new Error("Prontuário não encontrado.");
        label = `Prontuário · ${visit.visit_date}`;
        previousSnapshot = {
          chief_complaint: visit.chief_complaint,
          anamnesis: visit.anamnesis,
          physical_exam: visit.physical_exam,
          diagnosis: visit.diagnosis,
          conduct: visit.conduct,
          status: visit.status,
        };
        if (payload.apply_immediately ?? true) {
          Object.assign(visit, payload.changes, { updated_at: now });
        }
      } else {
        const doc = clinicalDemoStore.documents.find((d) => d.id === payload.correctable_id);
        if (!doc) throw new Error("Documento clínico não encontrado.");
        label = doc.title;
        previousSnapshot = {
          title: doc.title,
          content: doc.content,
          type: doc.type,
        };
        if (payload.apply_immediately ?? true) {
          Object.assign(doc, payload.changes, { updated_at: now });
        }
      }

      const newSnapshot = { ...previousSnapshot, ...payload.changes };
      const applyNow = payload.apply_immediately ?? true;
      const created: RecordCorrectionItem = {
        id: `cor-${Date.now()}`,
        correctable_type: payload.correctable_type,
        correctable_id: payload.correctable_id,
        correctable_label: label,
        requested_by: 1,
        requested_by_name: "Equipe Calazans",
        reason: payload.reason,
        previous_snapshot: previousSnapshot,
        new_snapshot: newSnapshot,
        applied_by: applyNow ? 1 : null,
        applied_by_name: applyNow ? "Equipe Calazans" : null,
        applied_at: applyNow ? now : null,
        created_at: now,
      };
      clinicalDemoStore.corrections.unshift(created);
      return created;
    }

    const { data } = await api.post<ApiEnvelope<RecordCorrectionItem>>("/corrections", payload);
    return data.data;
  },

  async applyCorrection(id: string): Promise<RecordCorrectionItem> {
    if (isDemoSession()) {
      const target = clinicalDemoStore.corrections.find((c) => c.id === id);
      if (!target) throw new Error("Correção não encontrada.");
      target.applied_by = 1;
      target.applied_by_name = "Equipe Calazans";
      target.applied_at = new Date().toISOString();
      return { ...target };
    }

    const { data } = await api.post<ApiEnvelope<RecordCorrectionItem>>(`/corrections/${id}/apply`);
    return data.data;
  },
};
