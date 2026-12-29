<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Support\Facades\DB;

return new class extends Migration
{
    public function up(): void
    {
        DB::table('exam_catalog')
            ->where('financial_category', 'Imagem')
            ->update(['financial_category' => 'Ultrassonografia']);

        DB::table('financial_transactions')
            ->where('financial_category', 'Imagem')
            ->update(['financial_category' => 'Ultrassonografia']);
    }

    public function down(): void
    {
        DB::table('exam_catalog')
            ->where('financial_category', 'Ultrassonografia')
            ->update(['financial_category' => 'Imagem']);

        DB::table('financial_transactions')
            ->where('financial_category', 'Ultrassonografia')
            ->update(['financial_category' => 'Imagem']);
    }
};
