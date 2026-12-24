export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[]

export type Database = {
  // Allows to automatically instantiate createClient with right options
  // instead of createClient<Database, { PostgrestVersion: 'XX' }>(URL, KEY)
  __InternalSupabase: {
    PostgrestVersion: "17.2"
  }
  public: {
    Tables: {
      appointments: {
        Row: {
          doctor_id: string
          exam_or_consult_type: string
          id: string
          notes: string | null
          patient_id: string
          scheduled_date: string
          scheduled_time: string
          status: string
        }
        ComputedFields: never
        Insert: {
          doctor_id: string
          exam_or_consult_type?: string
          id?: string
          notes?: string | null
          patient_id: string
          scheduled_date: string
          scheduled_time: string
          status?: string
        }
        Update: {
          doctor_id?: string
          exam_or_consult_type?: string
          id?: string
          notes?: string | null
          patient_id?: string
          scheduled_date?: string
          scheduled_time?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "appointments_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "appointments_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
        ]
      }
      cash_closings: {
        Row: {
          closed_by_name: string
          closed_by_user_id: string
          closing_date: string
          created_at: string
          declared_card: number
          declared_cash: number
          id: string
          notes: string | null
          system_total_card: number
          system_total_cash: number
          total_clinico: number
          total_imagem: number
          total_laboratorial: number
        }
        ComputedFields: never
        Insert: {
          closed_by_name?: string
          closed_by_user_id?: string
          closing_date?: string
          created_at?: string
          declared_card: number
          declared_cash: number
          id?: string
          notes?: string | null
          system_total_card?: number
          system_total_cash?: number
          total_clinico?: number
          total_imagem?: number
          total_laboratorial?: number
        }
        Update: {
          closed_by_name?: string
          closed_by_user_id?: string
          closing_date?: string
          created_at?: string
          declared_card?: number
          declared_cash?: number
          id?: string
          notes?: string | null
          system_total_card?: number
          system_total_cash?: number
          total_clinico?: number
          total_imagem?: number
          total_laboratorial?: number
        }
        Relationships: [
          {
            foreignKeyName: "cash_closings_closed_by_user_id_fkey"
            columns: ["closed_by_user_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      doctor_schedules: {
        Row: {
          active: boolean
          day_of_week: number | null
          doctor_id: string
          end_time: string
          has_ultrasound: boolean
          id: string
          service_type: string
          slot_duration_minutes: number
          specific_date: string | null
          start_time: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          day_of_week?: number | null
          doctor_id: string
          end_time: string
          has_ultrasound?: boolean
          id?: string
          service_type?: string
          slot_duration_minutes?: number
          specific_date?: string | null
          start_time: string
        }
        Update: {
          active?: boolean
          day_of_week?: number | null
          doctor_id?: string
          end_time?: string
          has_ultrasound?: boolean
          id?: string
          service_type?: string
          slot_duration_minutes?: number
          specific_date?: string | null
          start_time?: string
        }
        Relationships: [
          {
            foreignKeyName: "doctor_schedules_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
        ]
      }
      doctors: {
        Row: {
          active: boolean
          crm: string
          full_name: string
          id: string
          profile_id: string | null
          specialty: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          crm: string
          full_name: string
          id?: string
          profile_id?: string | null
          specialty: string
        }
        Update: {
          active?: boolean
          crm?: string
          full_name?: string
          id?: string
          profile_id?: string | null
          specialty?: string
        }
        Relationships: [
          {
            foreignKeyName: "doctors_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      employee_days_off: {
        Row: {
          approved_by: string | null
          created_at: string
          deduct_from_overtime: boolean
          employee_id: string
          hours_deducted: number
          id: string
          notes: string | null
          off_date: string
          status: string
        }
        ComputedFields: never
        Insert: {
          approved_by?: string | null
          created_at?: string
          deduct_from_overtime?: boolean
          employee_id: string
          hours_deducted?: number
          id?: string
          notes?: string | null
          off_date: string
          status?: string
        }
        Update: {
          approved_by?: string | null
          created_at?: string
          deduct_from_overtime?: boolean
          employee_id?: string
          hours_deducted?: number
          id?: string
          notes?: string | null
          off_date?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "employee_days_off_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "employee_days_off_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      employees: {
        Row: {
          active: boolean
          base_salary: number
          cpf: string | null
          daily_hours_target: number
          department: string
          email: string | null
          expected_clock_out: string
          expected_lunch_out: string
          full_name: string
          hire_date: string
          id: string
          job_title: string
          profile_id: string
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          base_salary?: number
          cpf?: string | null
          daily_hours_target?: number
          department?: string
          email?: string | null
          expected_clock_out?: string
          expected_lunch_out?: string
          full_name: string
          hire_date?: string
          id?: string
          job_title?: string
          profile_id: string
        }
        Update: {
          active?: boolean
          base_salary?: number
          cpf?: string | null
          daily_hours_target?: number
          department?: string
          email?: string | null
          expected_clock_out?: string
          expected_lunch_out?: string
          full_name?: string
          hire_date?: string
          id?: string
          job_title?: string
          profile_id?: string
        }
        Relationships: [
          {
            foreignKeyName: "employees_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: true
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      exam_catalog: {
        Row: {
          active: boolean
          created_at: string
          financial_category: string
          id: string
          name: string
          price_card: number
          price_cash: number
        }
        ComputedFields: never
        Insert: {
          active?: boolean
          created_at?: string
          financial_category: string
          id?: string
          name: string
          price_card: number
          price_cash: number
        }
        Update: {
          active?: boolean
          created_at?: string
          financial_category?: string
          id?: string
          name?: string
          price_card?: number
          price_cash?: number
        }
        Relationships: []
      }
      exam_results: {
        Row: {
          category: string
          created_at: string
          delivered_at: string | null
          doctor_id: string | null
          downloaded_at: string | null
          exam_date: string
          file_path: string | null
          id: string
          notes: string | null
          patient_id: string
          released_at: string | null
          status: string
          title: string
          uploaded_by: string
          viewed_at: string | null
        }
        ComputedFields: never
        Insert: {
          category: string
          created_at?: string
          delivered_at?: string | null
          doctor_id?: string | null
          downloaded_at?: string | null
          exam_date: string
          file_path?: string | null
          id?: string
          notes?: string | null
          patient_id: string
          released_at?: string | null
          status?: string
          title: string
          uploaded_by?: string
          viewed_at?: string | null
        }
        Update: {
          category?: string
          created_at?: string
          delivered_at?: string | null
          doctor_id?: string | null
          downloaded_at?: string | null
          exam_date?: string
          file_path?: string | null
          id?: string
          notes?: string | null
          patient_id?: string
          released_at?: string | null
          status?: string
          title?: string
          uploaded_by?: string
          viewed_at?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "exam_results_doctor_id_fkey"
            columns: ["doctor_id"]
            isOneToOne: false
            referencedRelation: "doctors"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_results_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "exam_results_uploaded_by_fkey"
            columns: ["uploaded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      financial_transactions: {
        Row: {
          amount: number
          created_at: string
          exam_catalog_id: string
          financial_category: string
          id: string
          notes: string | null
          patient_id: string
          payment_method: string
          recorded_by: string
          transaction_date: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          created_at?: string
          exam_catalog_id: string
          financial_category: string
          id?: string
          notes?: string | null
          patient_id: string
          payment_method: string
          recorded_by?: string
          transaction_date?: string
        }
        Update: {
          amount?: number
          created_at?: string
          exam_catalog_id?: string
          financial_category?: string
          id?: string
          notes?: string | null
          patient_id?: string
          payment_method?: string
          recorded_by?: string
          transaction_date?: string
        }
        Relationships: [
          {
            foreignKeyName: "financial_transactions_exam_catalog_id_fkey"
            columns: ["exam_catalog_id"]
            isOneToOne: false
            referencedRelation: "exam_catalog"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financial_transactions_patient_id_fkey"
            columns: ["patient_id"]
            isOneToOne: false
            referencedRelation: "patients"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "financial_transactions_recorded_by_fkey"
            columns: ["recorded_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      patients: {
        Row: {
          birth_date: string | null
          cpf: string
          created_at: string
          email: string | null
          full_name: string
          id: string
          phone: string | null
          profile_id: string | null
        }
        ComputedFields: never
        Insert: {
          birth_date?: string | null
          cpf: string
          created_at?: string
          email?: string | null
          full_name: string
          id?: string
          phone?: string | null
          profile_id?: string | null
        }
        Update: {
          birth_date?: string | null
          cpf?: string
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          phone?: string | null
          profile_id?: string | null
        }
        Relationships: [
          {
            foreignKeyName: "patients_profile_id_fkey"
            columns: ["profile_id"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
        ]
      }
      profiles: {
        Row: {
          birth_date: string | null
          cpf: string | null
          created_at: string
          email: string | null
          full_name: string
          id: string
          phone: string | null
        }
        ComputedFields: never
        Insert: {
          birth_date?: string | null
          cpf?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id: string
          phone?: string | null
        }
        Update: {
          birth_date?: string | null
          cpf?: string | null
          created_at?: string
          email?: string | null
          full_name?: string
          id?: string
          phone?: string | null
        }
        Relationships: []
      }
      salary_advances: {
        Row: {
          amount: number
          approved_at: string | null
          approved_by: string | null
          employee_id: string
          id: string
          reason: string | null
          request_date: string
          status: string
        }
        ComputedFields: never
        Insert: {
          amount: number
          approved_at?: string | null
          approved_by?: string | null
          employee_id: string
          id?: string
          reason?: string | null
          request_date?: string
          status?: string
        }
        Update: {
          amount?: number
          approved_at?: string | null
          approved_by?: string | null
          employee_id?: string
          id?: string
          reason?: string | null
          request_date?: string
          status?: string
        }
        Relationships: [
          {
            foreignKeyName: "salary_advances_approved_by_fkey"
            columns: ["approved_by"]
            isOneToOne: false
            referencedRelation: "profiles"
            referencedColumns: ["id"]
          },
          {
            foreignKeyName: "salary_advances_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      time_entries: {
        Row: {
          clock_in: string | null
          clock_out: string | null
          employee_id: string
          entry_date: string
          id: string
          lunch_in: string | null
          lunch_out: string | null
          notes: string | null
          overtime_minutes: number
        }
        ComputedFields: never
        Insert: {
          clock_in?: string | null
          clock_out?: string | null
          employee_id: string
          entry_date?: string
          id?: string
          lunch_in?: string | null
          lunch_out?: string | null
          notes?: string | null
          overtime_minutes?: number
        }
        Update: {
          clock_in?: string | null
          clock_out?: string | null
          employee_id?: string
          entry_date?: string
          id?: string
          lunch_in?: string | null
          lunch_out?: string | null
          notes?: string | null
          overtime_minutes?: number
        }
        Relationships: [
          {
            foreignKeyName: "time_entries_employee_id_fkey"
            columns: ["employee_id"]
            isOneToOne: false
            referencedRelation: "employees"
            referencedColumns: ["id"]
          },
        ]
      }
      user_roles: {
        Row: {
          id: string
          role: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        ComputedFields: never
        Insert: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id: string
        }
        Update: {
          id?: string
          role?: Database["public"]["Enums"]["app_role"]
          user_id?: string
        }
        Relationships: []
      }
    }
    Views: {
      [_ in never]: never
    }
    Functions: {
      clinic_adjust_clock: {
        Args: {
          arrival: string
          day: string
          departure: string
          employee: string
          justification: string
          lunch_leave: string
          lunch_return: string
        }
        Returns: string
      }
      clinic_available_slots: {
        Args: { day: string; doctor: string }
        Returns: {
          service: string
          slot: string
        }[]
      }
      clinic_leave_calendar: {
        Args: { month_start: string }
        Returns: {
          available: boolean
          day: string
          remaining: number
          ultrasound: boolean
        }[]
      }
      clinic_metrics: { Args: { day?: string }; Returns: Json }
      has_role: {
        Args: { r: Database["public"]["Enums"]["app_role"]; u: string }
        Returns: boolean
      }
      is_staff: { Args: Record<PropertyKey, never>; Returns: boolean }
      mark_exam_access: {
        Args: { download: boolean; exam_id: string }
        Returns: undefined
      }
      punch_clock: { Args: { kind: string }; Returns: undefined }
    }
    Enums: {
      app_role: "admin" | "recepcao" | "medico" | "paciente"
    }
    CompositeTypes: {
      [_ in never]: never
    }
  }
}

type DatabaseWithoutInternals = Omit<Database, "__InternalSupabase">

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, "public">]

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema["Tables"] & DefaultSchema["Views"])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Views"])[TableName] extends {
      Row: infer R
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema["Tables"] &
        DefaultSchema["Views"])
    ? (DefaultSchema["Tables"] &
        DefaultSchema["Views"])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R
      }
      ? R
      : never
    : never

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Insert: infer I
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I
      }
      ? I
      : never
    : never

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    | keyof DefaultSchema["Tables"]
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"]
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions["schema"]]["Tables"][TableName] extends {
      Update: infer U
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema["Tables"]
    ? DefaultSchema["Tables"][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U
      }
      ? U
      : never
    : never

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    | keyof DefaultSchema["Enums"]
    | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"]
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions["schema"]]["Enums"][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema["Enums"]
    ? DefaultSchema["Enums"][DefaultSchemaEnumNameOrOptions]
    : never

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    | keyof DefaultSchema["CompositeTypes"]
    | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"]
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends {
  schema: keyof DatabaseWithoutInternals
}
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions["schema"]]["CompositeTypes"][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema["CompositeTypes"]
    ? DefaultSchema["CompositeTypes"][PublicCompositeTypeNameOrOptions]
    : never

export const Constants = {
  public: {
    Enums: {
      app_role: ["admin", "recepcao", "medico", "paciente"],
    },
  },
} as const
