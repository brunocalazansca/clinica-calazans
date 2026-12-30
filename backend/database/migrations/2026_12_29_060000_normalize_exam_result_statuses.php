<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $driver = DB::getDriverName();

        if ($driver === 'pgsql') {
            DB::statement('ALTER TABLE exam_results DROP CONSTRAINT IF EXISTS exam_results_status_check');
        }

        // 1. Convert legacy "Disponível" rows without touching released_at, delivered_at, viewed_at, downloaded_at, or file_path
        DB::table('exam_results')
            ->where('status', 'Disponível')
            ->where('category', 'Laboratorial')
            ->update([
                'status' => 'Entregue',
            ]);

        DB::table('exam_results')
            ->where('status', 'Disponível')
            ->where('category', '!=', 'Laboratorial')
            ->update([
                'status' => 'Enviado',
            ]);

        // 2. Align non-laboratory rows already normalized to "Entregue" or "Em análise"
        //    with the 4-state model (Ultrassom/legacy: Realizado without file, Enviado with file)
        DB::table('exam_results')
            ->where('category', '!=', 'Laboratorial')
            ->where('status', 'Entregue')
            ->whereNotNull('file_path')
            ->update([
                'status' => 'Enviado',
            ]);

        DB::table('exam_results')
            ->where('category', '!=', 'Laboratorial')
            ->whereIn('status', ['Em análise', 'Entregue'])
            ->whereNull('file_path')
            ->update([
                'status' => 'Realizado',
            ]);

        // 3. Enforce allowed status values at the PostgreSQL database level (NOT VALID + VALIDATE avoids long exclusive locks)
        if ($driver === 'pgsql') {
            DB::statement("ALTER TABLE exam_results ADD CONSTRAINT exam_results_status_check CHECK (status IN ('Em análise', 'Entregue', 'Realizado', 'Enviado')) NOT VALID");
            DB::statement('ALTER TABLE exam_results VALIDATE CONSTRAINT exam_results_status_check');
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement('ALTER TABLE exam_results DROP CONSTRAINT IF EXISTS exam_results_status_check');
        }
    }
};
