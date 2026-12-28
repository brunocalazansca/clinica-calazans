<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $statements = [
            // financial_transactions
            'CREATE INDEX IF NOT EXISTS idx_perf_fin_tx_date_category ON financial_transactions (transaction_date, financial_category)',
            'CREATE INDEX IF NOT EXISTS idx_perf_fin_tx_payment_method ON financial_transactions (payment_method)',

            // exam_results
            'CREATE INDEX IF NOT EXISTS idx_perf_exam_results_patient_date ON exam_results (patient_id, exam_date)',
            'CREATE INDEX IF NOT EXISTS idx_perf_exam_results_status ON exam_results (status)',

            // time_entries
            'CREATE INDEX IF NOT EXISTS idx_perf_time_entries_emp_date ON time_entries (employee_id, entry_date)',

            // queue_entries
            'CREATE INDEX IF NOT EXISTS idx_perf_queue_status_created ON queue_entries (status, created_at)',
            'CREATE INDEX IF NOT EXISTS idx_perf_queue_doctor_id ON queue_entries (doctor_id)',

            // medication_movements
            'CREATE INDEX IF NOT EXISTS idx_perf_med_mov_medication_at ON medication_movements (medication_id, movement_at)',
            'CREATE INDEX IF NOT EXISTS idx_perf_med_mov_type_internal ON medication_movements (type, is_internal_use)',

            // clinical_visits
            'CREATE INDEX IF NOT EXISTS idx_perf_clinical_visits_patient_date ON clinical_visits (patient_id, visit_date)',

            // salary_advances
            'CREATE INDEX IF NOT EXISTS idx_perf_salary_advances_emp_status_date ON salary_advances (employee_id, status, request_date)',
        ];

        foreach ($statements as $sql) {
            DB::statement($sql);
        }
    }

    public function down(): void
    {
        $indexes = [
            'idx_perf_fin_tx_date_category',
            'idx_perf_fin_tx_payment_method',
            'idx_perf_exam_results_patient_date',
            'idx_perf_exam_results_status',
            'idx_perf_time_entries_emp_date',
            'idx_perf_queue_status_created',
            'idx_perf_queue_doctor_id',
            'idx_perf_med_mov_medication_at',
            'idx_perf_med_mov_type_internal',
            'idx_perf_clinical_visits_patient_date',
            'idx_perf_salary_advances_emp_status_date',
        ];

        foreach ($indexes as $index) {
            DB::statement("DROP INDEX IF EXISTS {$index}");
        }
    }
};
