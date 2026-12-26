<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('employees', function (Blueprint $table): void {
            $table->index(['active', 'department'], 'idx_employees_active_department');
            $table->index('user_id', 'idx_employees_user_id');
        });

        Schema::table('doctor_schedules', function (Blueprint $table): void {
            $table->index(['active', 'has_ultrasound', 'specific_date'], 'idx_doctor_schedules_ultrasound_date');
            $table->index(['active', 'has_ultrasound', 'day_of_week'], 'idx_doctor_schedules_ultrasound_dow');
            $table->index(['doctor_id', 'active', 'specific_date'], 'idx_doctor_schedules_doctor_date');
        });

        Schema::table('appointments', function (Blueprint $table): void {
            $table->index(['scheduled_date', 'status'], 'idx_appointments_date_status');
            $table->index(['doctor_id', 'scheduled_date', 'status'], 'idx_appointments_doctor_date_status');
            $table->index(['patient_id', 'scheduled_date'], 'idx_appointments_patient_date');
        });

        Schema::table('exam_results', function (Blueprint $table): void {
            $table->index('released_at', 'idx_exam_results_released_at');
            $table->index(['patient_id', 'status', 'exam_date'], 'idx_exam_results_patient_status_date');
            $table->index(['doctor_id', 'exam_date'], 'idx_exam_results_doctor_date');
            $table->index(['exam_date', 'created_at'], 'idx_exam_results_exam_date_created');
        });

        Schema::table('financial_transactions', function (Blueprint $table): void {
            $table->index(['transaction_date', 'payment_method'], 'idx_fin_tx_date_payment');
            $table->index(['transaction_date', 'financial_category', 'payment_method'], 'idx_fin_tx_series');
            $table->index('patient_id', 'idx_fin_tx_patient_id');
        });

        Schema::table('time_entries', function (Blueprint $table): void {
            $table->index(['entry_date', 'clock_in', 'clock_out'], 'idx_time_entries_open_date');
            $table->index(['employee_id', 'entry_date'], 'idx_time_entries_emp_date');
        });

        Schema::table('employee_days_off', function (Blueprint $table): void {
            $table->index(['status', 'off_date', 'employee_id'], 'idx_days_off_status_date_emp');
            $table->index(['employee_id', 'status'], 'idx_days_off_emp_status');
        });

        Schema::table('salary_advances', function (Blueprint $table): void {
            $table->index(['request_date', 'status'], 'idx_salary_advances_date_status');
            $table->index(['employee_id', 'request_date'], 'idx_salary_advances_emp_date');
        });

        Schema::table('queue_entries', function (Blueprint $table): void {
            $table->index(['doctor_id', 'status', 'created_at'], 'idx_queue_doctor_status_created');
        });

        Schema::table('clinical_visits', function (Blueprint $table): void {
            $table->index(['doctor_id', 'visit_date'], 'idx_clinical_visits_doctor_date');
            $table->index(['visit_date', 'status'], 'idx_clinical_visits_date_status');
        });

        Schema::table('clinical_documents', function (Blueprint $table): void {
            $table->index(['doctor_id', 'issued_at'], 'idx_clinical_docs_doctor_issued');
        });

        Schema::table('document_reviews', function (Blueprint $table): void {
            $table->index(['status', 'created_at'], 'idx_doc_reviews_status_created');
        });

        Schema::table('record_corrections', function (Blueprint $table): void {
            $table->index(['applied_at', 'created_at'], 'idx_record_corrections_applied_created');
        });
    }

    public function down(): void
    {
        Schema::table('employees', function (Blueprint $table): void {
            $table->dropIndex('idx_employees_active_department');
            $table->dropIndex('idx_employees_user_id');
        });

        Schema::table('doctor_schedules', function (Blueprint $table): void {
            $table->dropIndex('idx_doctor_schedules_ultrasound_date');
            $table->dropIndex('idx_doctor_schedules_ultrasound_dow');
            $table->dropIndex('idx_doctor_schedules_doctor_date');
        });

        Schema::table('appointments', function (Blueprint $table): void {
            $table->dropIndex('idx_appointments_date_status');
            $table->dropIndex('idx_appointments_doctor_date_status');
            $table->dropIndex('idx_appointments_patient_date');
        });

        Schema::table('exam_results', function (Blueprint $table): void {
            $table->dropIndex('idx_exam_results_released_at');
            $table->dropIndex('idx_exam_results_patient_status_date');
            $table->dropIndex('idx_exam_results_doctor_date');
            $table->dropIndex('idx_exam_results_exam_date_created');
        });

        Schema::table('financial_transactions', function (Blueprint $table): void {
            $table->dropIndex('idx_fin_tx_date_payment');
            $table->dropIndex('idx_fin_tx_series');
            $table->dropIndex('idx_fin_tx_patient_id');
        });

        Schema::table('time_entries', function (Blueprint $table): void {
            $table->dropIndex('idx_time_entries_open_date');
            $table->dropIndex('idx_time_entries_emp_date');
        });

        Schema::table('employee_days_off', function (Blueprint $table): void {
            $table->dropIndex('idx_days_off_status_date_emp');
            $table->dropIndex('idx_days_off_emp_status');
        });

        Schema::table('salary_advances', function (Blueprint $table): void {
            $table->dropIndex('idx_salary_advances_date_status');
            $table->dropIndex('idx_salary_advances_emp_date');
        });

        Schema::table('queue_entries', function (Blueprint $table): void {
            $table->dropIndex('idx_queue_doctor_status_created');
        });

        Schema::table('clinical_visits', function (Blueprint $table): void {
            $table->dropIndex('idx_clinical_visits_doctor_date');
            $table->dropIndex('idx_clinical_visits_date_status');
        });

        Schema::table('clinical_documents', function (Blueprint $table): void {
            $table->dropIndex('idx_clinical_docs_doctor_issued');
        });

        Schema::table('document_reviews', function (Blueprint $table): void {
            $table->dropIndex('idx_doc_reviews_status_created');
        });

        Schema::table('record_corrections', function (Blueprint $table): void {
            $table->dropIndex('idx_record_corrections_applied_created');
        });
    }
};
