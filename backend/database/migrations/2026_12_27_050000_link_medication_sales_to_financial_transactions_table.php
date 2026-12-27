<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('financial_transactions', function (Blueprint $table): void {
            $table->uuid('patient_id')->nullable()->change();
            $table->uuid('exam_catalog_id')->nullable()->change();
            $table->foreignUuid('medication_movement_id')
                ->nullable()
                ->after('exam_catalog_id')
                ->constrained('medication_movements')
                ->nullOnDelete();
            $table->string('item_label', 255)->nullable()->after('medication_movement_id');

            $table->index('medication_movement_id', 'financial_transactions_medication_movement_idx');
        });
    }

    public function down(): void
    {
        Schema::table('financial_transactions', function (Blueprint $table): void {
            $table->dropIndex('financial_transactions_medication_movement_idx');
            $table->dropConstrainedForeignId('medication_movement_id');
            $table->dropColumn('item_label');
            $table->uuid('exam_catalog_id')->nullable(false)->change();
            $table->uuid('patient_id')->nullable(false)->change();
        });
    }
};
