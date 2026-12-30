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

        // Convert any non-laboratory "Enviado" rows to "Disponível", preserving file_path and timestamps
        DB::table('exam_results')
            ->where('status', 'Enviado')
            ->update([
                'status' => 'Disponível',
            ]);

        if ($driver === 'pgsql') {
            DB::statement("ALTER TABLE exam_results ADD CONSTRAINT exam_results_status_check CHECK (status IN ('Em análise', 'Entregue', 'Aguardando', 'Realizado', 'Disponível')) NOT VALID");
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
