<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('queue_entries', function (Blueprint $table): void {
            $table->uuid('doctor_id')->nullable()->change();
            $table->foreignUuid('exam_result_id')
                ->nullable()
                ->after('appointment_id')
                ->constrained('exam_results')
                ->nullOnDelete();

            $table->index('exam_result_id');
        });
    }

    public function down(): void
    {
        Schema::table('queue_entries', function (Blueprint $table): void {
            $table->dropIndex(['exam_result_id']);
            $table->dropConstrainedForeignId('exam_result_id');
            $table->uuid('doctor_id')->nullable(false)->change();
        });
    }
};
