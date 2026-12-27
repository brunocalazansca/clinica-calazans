<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('medication_movements', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('medication_id')->constrained('medications')->restrictOnDelete();
            $table->string('type', 20);
            $table->integer('quantity');
            $table->decimal('unit_price', 10, 2);
            $table->decimal('total_price', 10, 2);
            $table->timestamp('movement_at');
            $table->string('batch_number', 80)->nullable();
            $table->date('expiration_date')->nullable();
            $table->string('reason', 255)->nullable();
            $table->foreignUuid('patient_id')->nullable()->constrained('patients')->nullOnDelete();
            $table->foreignId('user_id')->constrained('users')->restrictOnDelete();
            $table->timestamps();

            $table->index(['medication_id', 'movement_at'], 'idx_med_mov_medication_at');
            $table->index(['type', 'movement_at'], 'idx_med_mov_type_at');
            $table->index('movement_at', 'idx_med_mov_at');
            $table->index('patient_id', 'idx_med_mov_patient');
            $table->index('user_id', 'idx_med_mov_user');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('medication_movements');
    }
};
