<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('clinical_visits', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('patient_id')->constrained('patients')->restrictOnDelete();
            $table->foreignUuid('doctor_id')->constrained('doctors')->restrictOnDelete();
            $table->foreignUuid('queue_entry_id')->nullable()->constrained('queue_entries')->nullOnDelete();
            $table->date('visit_date');
            $table->text('chief_complaint')->nullable();
            $table->longText('anamnesis')->nullable();
            $table->longText('physical_exam')->nullable();
            $table->longText('diagnosis')->nullable();
            $table->longText('conduct')->nullable();
            $table->string('status', 20)->default('rascunho');
            $table->timestamps();

            $table->index(['patient_id', 'visit_date']);
            $table->index('doctor_id');
            $table->index('status');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('clinical_visits');
    }
};
