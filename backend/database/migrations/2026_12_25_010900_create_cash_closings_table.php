<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('cash_closings', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->date('closing_date')->unique();
            $table->foreignId('closed_by_user_id')->constrained('users')->restrictOnDelete();
            $table->string('closed_by_name');
            $table->decimal('system_total_cash', 12, 2)->default(0);
            $table->decimal('system_total_card', 12, 2)->default(0);
            $table->decimal('declared_cash', 12, 2);
            $table->decimal('declared_card', 12, 2);
            $table->decimal('total_laboratorial', 12, 2)->default(0);
            $table->decimal('total_clinico', 12, 2)->default(0);
            $table->decimal('total_imagem', 12, 2)->default(0);
            $table->text('notes')->nullable();
            $table->timestamps();

            $table->index('closed_by_user_id');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('cash_closings');
    }
};
