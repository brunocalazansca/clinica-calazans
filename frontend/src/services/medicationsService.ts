import { api, isDemoSession, type ApiEnvelope } from "./api";

export type MedicationStockStatus = "normal" | "baixo" | "zerado";
export type MedicationMovementType = "entrada" | "saida";

export interface MedicationItem {
  id: string;
  name: string;
  description: string | null;
  unit: string;
  current_stock: number;
  min_stock: number;
  unit_price: number;
  stock_value: number;
  stock_status: MedicationStockStatus;
  active: boolean;
  is_internal_use: boolean;
  created_at: string;
  updated_at: string;
}

export interface MedicationMovementItem {
  id: string;
  medication_id: string;
  medication_name: string | null;
  medication_unit: string | null;
  type: MedicationMovementType;
  is_internal_use: boolean;
  quantity: number;
  unit_price: number;
  total_price: number;
  movement_at: string;
  batch_number: string | null;
  expiration_date: string | null;
  reason: string | null;
  patient_id: string | null;
  patient_name: string | null;
  user_id: number | null;
  user_name: string | null;
  financial_transaction_id?: string | null;
  payment_method?: "Dinheiro" | "Cartão" | null;
  created_at: string;
}

export interface MedicationSummary {
  total_medications: number;
  sale_items_count: number;
  internal_use_items_count: number;
  low_stock_count: number;
  zero_stock_count: number;
  critical_stock_count: number;
  total_stock_value: number;
  sale_stock_value: number;
  internal_use_stock_value: number;
  movements_today_count: number;
  monthly_entries_quantity: number;
  monthly_entries_value: number;
  monthly_exits_quantity: number;
  monthly_exits_value: number;
  monthly_sale_exits_value: number;
  monthly_internal_exits_value: number;
  month: string;
  is_internal_use_filter?: boolean | null;
}

export interface PaginatedResult<T> {
  items: T[];
  meta: {
    current_page: number;
    per_page: number;
    total: number;
    last_page: number;
  };
}

export interface CreateMedicationPayload {
  name: string;
  description?: string | null;
  unit: string;
  min_stock?: number;
  unit_price: number;
  active?: boolean;
  is_internal_use?: boolean;
}

export interface RegisterMovementPayload {
  medication_id: string;
  type: MedicationMovementType;
  quantity: number;
  unit_price?: number | null;
  movement_at?: string | null;
  batch_number?: string | null;
  expiration_date?: string | null;
  reason?: string | null;
  patient_id?: string | null;
  patient_name?: string | null;
  payment_method?: "Dinheiro" | "Cartão" | null;
}

function computeStatus(stock: number, min: number): MedicationStockStatus {
  if (stock <= 0) return "zerado";
  if (stock <= min) return "baixo";
  return "normal";
}

const demoMedications: MedicationItem[] = [
  {
    id: "med-1",
    name: "Gel Condutor Ultrassom 1L",
    description: "Gel neutro hidrossolúvel para exames de ultrassonografia.",
    unit: "frasco",
    current_stock: 14,
    min_stock: 5,
    unit_price: 0,
    stock_value: 0,
    stock_status: "normal",
    active: true,
    is_internal_use: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: "med-2",
    name: "Dipirona Sódica 500mg/mL",
    description: "Solução injetável para atendimento ambulatorial.",
    unit: "ampola",
    current_stock: 4,
    min_stock: 8,
    unit_price: 12.5,
    stock_value: 50,
    stock_status: "baixo",
    active: true,
    is_internal_use: false,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
  {
    id: "med-3",
    name: "Luva Procedimento Nitrílica M",
    description: "Caixa com 100 unidades para consumo interno das salas.",
    unit: "caixa",
    current_stock: 0,
    min_stock: 6,
    unit_price: 0,
    stock_value: 0,
    stock_status: "zerado",
    active: true,
    is_internal_use: true,
    created_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
  },
];

const demoMovements: MedicationMovementItem[] = [
  {
    id: "mov-1",
    medication_id: "med-1",
    medication_name: "Gel Condutor Ultrassom 1L",
    medication_unit: "frasco",
    type: "entrada",
    is_internal_use: true,
    quantity: 16,
    unit_price: 0,
    total_price: 0,
    movement_at: new Date().toISOString(),
    batch_number: "LOTE-2026-09",
    expiration_date: "2027-11-30",
    reason: "Compra fornecedor MedSupply",
    patient_id: null,
    patient_name: null,
    user_id: 1,
    user_name: "Equipe Demonstração",
    created_at: new Date().toISOString(),
  },
  {
    id: "mov-2",
    medication_id: "med-1",
    medication_name: "Gel Condutor Ultrassom 1L",
    medication_unit: "frasco",
    type: "saida",
    is_internal_use: true,
    quantity: 2,
    unit_price: 0,
    total_price: 0,
    movement_at: new Date().toISOString(),
    batch_number: null,
    expiration_date: null,
    reason: "Uso em sala de ultrassonografia",
    patient_id: null,
    patient_name: null,
    user_id: 1,
    user_name: "Equipe Demonstração",
    created_at: new Date().toISOString(),
  },
];

export const medicationsService = {
  async getMedications(params?: {
    q?: string;
    stock_status?: string;
    is_internal_use?: boolean | undefined;
    page?: number;
    per_page?: number;
  }): Promise<PaginatedResult<MedicationItem>> {
    if (isDemoSession()) {
      const term = (params?.q ?? "").trim().toLowerCase();
      const filtered = demoMedications.filter((m) => {
        if (!m.active) return false;
        if (
          params?.is_internal_use !== undefined &&
          m.is_internal_use !== params.is_internal_use
        ) {
          return false;
        }
        if (params?.stock_status && params.stock_status !== "todos" && m.stock_status !== params.stock_status) {
          return false;
        }
        if (term) {
          return (
            m.name.toLowerCase().includes(term) ||
            (m.description ?? "").toLowerCase().includes(term) ||
            m.unit.toLowerCase().includes(term)
          );
        }
        return true;
      });
      return {
        items: filtered,
        meta: {
          current_page: 1,
          per_page: 25,
          total: filtered.length,
          last_page: 1,
        },
      };
    }

    const { data } = await api.get<ApiEnvelope<MedicationItem[]>>("/medications", {
      params: {
        ...(params?.q ? { q: params.q } : {}),
        ...(params?.stock_status && params.stock_status !== "todos"
          ? { stock_status: params.stock_status }
          : {}),
        ...(params?.is_internal_use !== undefined
          ? { is_internal_use: params.is_internal_use }
          : {}),
        page: params?.page ?? 1,
        per_page: params?.per_page ?? 25,
      },
    });
    return {
      items: data.data ?? [],
      meta: data.meta ?? {
        current_page: 1,
        per_page: 25,
        total: (data.data ?? []).length,
        last_page: 1,
      },
    };
  },

  async createMedication(payload: CreateMedicationPayload): Promise<MedicationItem> {
    if (isDemoSession()) {
      const now = new Date().toISOString();
      const minStock = payload.min_stock ?? 5;
      const isInternal = payload.is_internal_use ?? false;
      const created: MedicationItem = {
        id: `med-${Date.now()}`,
        name: payload.name.trim(),
        description: payload.description?.trim() || null,
        unit: payload.unit.trim(),
        current_stock: 0,
        min_stock: minStock,
        unit_price: isInternal ? 0 : Number(payload.unit_price),
        stock_value: 0,
        stock_status: computeStatus(0, minStock),
        active: payload.active ?? true,
        is_internal_use: isInternal,
        created_at: now,
        updated_at: now,
      };
      demoMedications.unshift(created);
      return created;
    }

    const { data } = await api.post<ApiEnvelope<MedicationItem>>("/medications", payload);
    return data.data;
  },

  async updateMedication(
    id: string,
    payload: Partial<CreateMedicationPayload>,
  ): Promise<MedicationItem> {
    if (isDemoSession()) {
      const target = demoMedications.find((m) => m.id === id);
      if (!target) throw new Error("Medicamento não encontrado.");
      const nextInternal =
        payload.is_internal_use !== undefined ? payload.is_internal_use : target.is_internal_use;
      Object.assign(target, {
        ...(payload.name !== undefined ? { name: payload.name.trim() } : {}),
        ...(payload.description !== undefined
          ? { description: payload.description?.trim() || null }
          : {}),
        ...(payload.unit !== undefined ? { unit: payload.unit.trim() } : {}),
        ...(payload.min_stock !== undefined ? { min_stock: payload.min_stock } : {}),
        ...(nextInternal
          ? { unit_price: 0 }
          : payload.unit_price !== undefined
            ? { unit_price: Number(payload.unit_price) }
            : {}),
        ...(payload.active !== undefined ? { active: payload.active } : {}),
        is_internal_use: nextInternal,
        updated_at: new Date().toISOString(),
      });
      target.stock_value = Number((target.current_stock * target.unit_price).toFixed(2));
      target.stock_status = computeStatus(target.current_stock, target.min_stock);
      return { ...target };
    }

    const { data } = await api.put<ApiEnvelope<MedicationItem>>(`/medications/${id}`, payload);
    return data.data;
  },

  async deleteMedication(id: string): Promise<{ deleted: boolean; deactivated: boolean }> {
    if (isDemoSession()) {
      const target = demoMedications.find((m) => m.id === id);
      if (target) {
        if (demoMovements.some((mv) => mv.medication_id === id)) {
          target.active = false;
          return { deleted: false, deactivated: true };
        }
        const idx = demoMedications.findIndex((m) => m.id === id);
        if (idx >= 0) demoMedications.splice(idx, 1);
      }
      return { deleted: true, deactivated: false };
    }

    const { data } = await api.delete<ApiEnvelope<{ deleted: boolean; deactivated: boolean }>>(
      `/medications/${id}`,
    );
    return data.data;
  },

  async getMedicationSummary(params?: {
    is_internal_use?: boolean | undefined;
  }): Promise<MedicationSummary> {
    if (isDemoSession()) {
      const active = demoMedications.filter(
        (m) =>
          m.active &&
          (params?.is_internal_use === undefined || m.is_internal_use === params.is_internal_use),
      );
      const low = active.filter((m) => m.stock_status === "baixo").length;
      const zero = active.filter((m) => m.stock_status === "zerado").length;
      const totalVal = active.reduce((sum, m) => sum + m.stock_value, 0);
      const saleVal = active
        .filter((m) => !m.is_internal_use)
        .reduce((sum, m) => sum + m.stock_value, 0);
      const internalVal = active
        .filter((m) => m.is_internal_use)
        .reduce((sum, m) => sum + m.stock_value, 0);

      const scopedMovements = demoMovements.filter(
        (mv) =>
          params?.is_internal_use === undefined || mv.is_internal_use === params.is_internal_use,
      );
      const todayKey = new Date().toISOString().slice(0, 10);
      const todayCount = scopedMovements.filter((mv) => mv.movement_at.startsWith(todayKey)).length;
      return {
        total_medications: active.length,
        sale_items_count: active.filter((m) => !m.is_internal_use).length,
        internal_use_items_count: active.filter((m) => m.is_internal_use).length,
        low_stock_count: low,
        zero_stock_count: zero,
        critical_stock_count: low + zero,
        total_stock_value: Number(totalVal.toFixed(2)),
        sale_stock_value: Number(saleVal.toFixed(2)),
        internal_use_stock_value: Number(internalVal.toFixed(2)),
        movements_today_count: todayCount,
        monthly_entries_quantity: scopedMovements
          .filter((mv) => mv.type === "entrada")
          .reduce((s, mv) => s + mv.quantity, 0),
        monthly_entries_value: scopedMovements
          .filter((mv) => mv.type === "entrada")
          .reduce((s, mv) => s + mv.total_price, 0),
        monthly_exits_quantity: scopedMovements
          .filter((mv) => mv.type === "saida")
          .reduce((s, mv) => s + mv.quantity, 0),
        monthly_exits_value: scopedMovements
          .filter((mv) => mv.type === "saida")
          .reduce((s, mv) => s + mv.total_price, 0),
        monthly_sale_exits_value: scopedMovements
          .filter((mv) => mv.type === "saida" && !mv.is_internal_use)
          .reduce((s, mv) => s + mv.total_price, 0),
        monthly_internal_exits_value: scopedMovements
          .filter((mv) => mv.type === "saida" && mv.is_internal_use)
          .reduce((s, mv) => s + mv.total_price, 0),
        month: todayKey.slice(0, 7),
        is_internal_use_filter: params?.is_internal_use ?? null,
      };
    }

    const { data } = await api.get<ApiEnvelope<MedicationSummary>>("/medications/summary", {
      params:
        params?.is_internal_use !== undefined
          ? { is_internal_use: params.is_internal_use }
          : undefined,
    });
    return data.data;
  },

  async getMedicationMovements(params?: {
    medication_id?: string;
    type?: string;
    is_internal_use?: boolean | undefined;
    start_date?: string;
    end_date?: string;
    page?: number;
    per_page?: number;
  }): Promise<PaginatedResult<MedicationMovementItem>> {
    if (isDemoSession()) {
      const filtered = demoMovements.filter((mv) => {
        if (
          params?.is_internal_use !== undefined &&
          mv.is_internal_use !== params.is_internal_use
        ) {
          return false;
        }
        if (params?.medication_id && params.medication_id !== "all" && mv.medication_id !== params.medication_id) {
          return false;
        }
        if (params?.type && params.type !== "all" && mv.type !== params.type) {
          return false;
        }
        const day = mv.movement_at.slice(0, 10);
        if (params?.start_date && day < params.start_date) return false;
        if (params?.end_date && day > params.end_date) return false;
        return true;
      });
      return {
        items: filtered,
        meta: {
          current_page: 1,
          per_page: 25,
          total: filtered.length,
          last_page: 1,
        },
      };
    }

    const { data } = await api.get<ApiEnvelope<MedicationMovementItem[]>>(
      "/medications/movements",
      {
        params: {
          ...(params?.medication_id && params.medication_id !== "all"
            ? { medication_id: params.medication_id }
            : {}),
          ...(params?.type && params.type !== "all" ? { type: params.type } : {}),
          ...(params?.is_internal_use !== undefined
            ? { is_internal_use: params.is_internal_use }
            : {}),
          ...(params?.start_date ? { start_date: params.start_date } : {}),
          ...(params?.end_date ? { end_date: params.end_date } : {}),
          page: params?.page ?? 1,
          per_page: params?.per_page ?? 25,
        },
      },
    );
    return {
      items: data.data ?? [],
      meta: data.meta ?? {
        current_page: 1,
        per_page: 25,
        total: (data.data ?? []).length,
        last_page: 1,
      },
    };
  },

  async registerMovement(payload: RegisterMovementPayload): Promise<MedicationMovementItem> {
    if (isDemoSession()) {
      const med = demoMedications.find((m) => m.id === payload.medication_id);
      if (!med) throw new Error("Medicamento não encontrado.");
      if (payload.type === "saida" && med.current_stock < payload.quantity) {
        throw new Error("Estoque insuficiente para esta saída");
      }
      const unitPrice = med.is_internal_use
        ? 0
        : payload.unit_price !== undefined && payload.unit_price !== null
          ? Number(payload.unit_price)
          : med.unit_price;
      const totalPrice = med.is_internal_use ? 0 : Number((payload.quantity * unitPrice).toFixed(2));
      if (payload.type === "entrada") {
        med.current_stock += payload.quantity;
        if (!med.is_internal_use && payload.unit_price !== undefined && payload.unit_price !== null) {
          med.unit_price = unitPrice;
        }
      } else {
        med.current_stock -= payload.quantity;
      }
      med.stock_value = Number((med.current_stock * med.unit_price).toFixed(2));
      med.stock_status = computeStatus(med.current_stock, med.min_stock);

      const now = new Date().toISOString();
      const created: MedicationMovementItem = {
        id: `mov-${Date.now()}`,
        medication_id: med.id,
        medication_name: med.name,
        medication_unit: med.unit,
        type: payload.type,
        is_internal_use: med.is_internal_use,
        quantity: payload.quantity,
        unit_price: unitPrice,
        total_price: totalPrice,
        movement_at: payload.movement_at ? new Date(payload.movement_at).toISOString() : now,
        batch_number: payload.batch_number?.trim() || null,
        expiration_date: payload.expiration_date || null,
        reason: payload.reason?.trim() || null,
        patient_id: payload.patient_id || null,
        patient_name: payload.patient_name || null,
        user_id: 1,
        user_name: "Equipe Demonstração",
        financial_transaction_id:
          payload.type === "saida" && !med.is_internal_use ? `fin-${Date.now()}` : null,
        payment_method:
          payload.type === "saida" && !med.is_internal_use
            ? (payload.payment_method ?? "Dinheiro")
            : null,
        created_at: now,
      };
      demoMovements.unshift(created);
      return created;
    }

    const { data } = await api.post<ApiEnvelope<MedicationMovementItem>>("/medications/movements", {
      medication_id: payload.medication_id,
      type: payload.type,
      quantity: payload.quantity,
      ...(payload.unit_price !== undefined && payload.unit_price !== null
        ? { unit_price: payload.unit_price }
        : {}),
      ...(payload.movement_at ? { movement_at: payload.movement_at } : {}),
      ...(payload.batch_number?.trim() ? { batch_number: payload.batch_number.trim() } : {}),
      ...(payload.expiration_date ? { expiration_date: payload.expiration_date } : {}),
      ...(payload.reason?.trim() ? { reason: payload.reason.trim() } : {}),
      ...(payload.patient_id ? { patient_id: payload.patient_id } : {}),
      ...(payload.type === "saida" && payload.payment_method
        ? { payment_method: payload.payment_method }
        : {}),
    });
    return data.data;
  },
};
