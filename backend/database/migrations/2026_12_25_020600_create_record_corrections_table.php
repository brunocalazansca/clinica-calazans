<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('record_corrections', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('correctable_type', 120);
            $table->uuid('correctable_id');
            $table->foreignId('requested_by')->constrained('users')->restrictOnDelete();
            $table->text('reason');
            $table->json('previous_snapshot');
            $table->json('new_snapshot');
            $table->foreignId('applied_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('applied_at')->nullable();
            $table->timestamps();

            $table->index(['correctable_type', 'correctable_id']);
            $table->index('applied_at');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('record_corrections');
    }
};
