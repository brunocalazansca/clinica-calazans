<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('employees', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignId('user_id')->nullable()->unique()->constrained()->nullOnDelete();
            $table->string('full_name');
            $table->string('cpf', 20)->nullable()->unique();
            $table->string('email')->nullable();
            $table->string('job_title')->default('Recepcionista');
            $table->string('department')->default('Recepção');
            $table->decimal('base_salary', 12, 2)->default(0);
            $table->unsignedTinyInteger('daily_hours_target')->default(8);
            $table->string('expected_lunch_out', 8)->default('12:00');
            $table->string('expected_clock_out', 8)->default('18:00');
            $table->date('hire_date');
            $table->boolean('active')->default(true);
            $table->timestamps();

            $table->index(['active', 'department']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('employees');
    }
};
