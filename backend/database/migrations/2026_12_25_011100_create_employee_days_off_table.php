<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('employee_days_off', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('employee_id')->constrained('employees')->restrictOnDelete();
            $table->date('off_date');
            $table->boolean('deduct_from_overtime')->default(false);
            $table->unsignedSmallInteger('hours_deducted')->default(0);
            $table->string('status', 20)->default('Pendente');
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->unique(['employee_id', 'off_date']);
            $table->index('off_date');
            $table->index('approved_by');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('employee_days_off');
    }
};
