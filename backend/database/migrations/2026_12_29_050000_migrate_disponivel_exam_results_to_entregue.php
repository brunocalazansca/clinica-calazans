<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        $now = now();

        DB::table('exam_results')
            ->where('status', 'Disponível')
            ->update([
                'status' => 'Entregue',
                'released_at' => DB::raw('COALESCE(released_at, updated_at, CURRENT_TIMESTAMP)'),
                'delivered_at' => DB::raw('COALESCE(delivered_at, released_at, updated_at, CURRENT_TIMESTAMP)'),
                'updated_at' => $now,
            ]);
    }

    public function down(): void
    {
        // Irreversible data normalization (status "Disponível" has been retired).
    }
};
