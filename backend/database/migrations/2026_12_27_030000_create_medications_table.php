<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('medications', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('name');
            $table->text('description')->nullable();
            $table->string('unit', 40);
            $table->integer('current_stock')->default(0);
            $table->integer('min_stock')->default(5);
            $table->decimal('unit_price', 10, 2)->default(0);
            $table->boolean('active')->default(true);
            $table->timestamps();

            $table->index(['active', 'current_stock'], 'idx_medications_active_stock');
            $table->index('name', 'idx_medications_name');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('medications');
    }
};
