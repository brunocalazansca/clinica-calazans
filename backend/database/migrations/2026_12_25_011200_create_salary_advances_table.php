<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('salary_advances', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->foreignUuid('employee_id')->constrained('employees')->restrictOnDelete();
            $table->decimal('amount', 12, 2);
            $table->date('request_date');
            $table->text('reason')->nullable();
            $table->string('status', 30)->default('Pendente');
            $table->foreignId('approved_by')->nullable()->constrained('users')->nullOnDelete();
            $table->timestamp('approved_at')->nullable();
            $table->timestamps();

            $table->index('employee_id');
            $table->index('approved_by');
            $table->index('request_date');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('salary_advances');
    }
};
