<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('doctor_schedules', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('doctor_id')->constrained('doctors')->cascadeOnDelete();
            $table->unsignedTinyInteger('day_of_week')->nullable();
            $table->date('specific_date')->nullable();
            $table->string('start_time', 8);
            $table->string('end_time', 8);
            $table->string('service_type')->default('Consulta');
            $table->boolean('has_ultrasound')->default(false);
            $table->unsignedSmallInteger('slot_duration_minutes')->default(30);
            $table->boolean('active')->default(true);
            $table->timestamps();

            $table->index('doctor_id');
            $table->index('specific_date');
            $table->index('day_of_week');
            $table->index(['active', 'has_ultrasound']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('doctor_schedules');
    }
};
