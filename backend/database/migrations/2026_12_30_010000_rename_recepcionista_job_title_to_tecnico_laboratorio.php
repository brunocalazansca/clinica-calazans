<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('employees')
            ->where('job_title', 'Recepcionista')
            ->update([
                'job_title' => 'Técnico(a) de Laboratório',
            ]);

        if (DB::getDriverName() === 'pgsql') {
            DB::statement("ALTER TABLE employees ALTER COLUMN job_title SET DEFAULT 'Técnico(a) de Laboratório'");
        }
    }

    public function down(): void
    {
        if (DB::getDriverName() === 'pgsql') {
            DB::statement("ALTER TABLE employees ALTER COLUMN job_title SET DEFAULT 'Recepcionista'");
        }
    }
};
