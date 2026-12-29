<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('financial_transactions', function (Blueprint $table): void {
            $table->foreignUuid('exam_result_id')
                ->nullable()
                ->after('medication_movement_id')
                ->constrained('exam_results')
                ->nullOnDelete();

            $table->index('exam_result_id', 'financial_transactions_exam_result_idx');
        });
    }

    public function down(): void
    {
        Schema::table('financial_transactions', function (Blueprint $table): void {
            $table->dropIndex('financial_transactions_exam_result_idx');
            $table->dropConstrainedForeignId('exam_result_id');
        });
    }
};
