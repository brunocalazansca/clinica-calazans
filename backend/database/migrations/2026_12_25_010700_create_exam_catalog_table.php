<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('exam_catalog', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('name');
            $table->string('financial_category', 30);
            $table->decimal('price_cash', 12, 2);
            $table->decimal('price_card', 12, 2);
            $table->boolean('active')->default(true);
            $table->timestamps();

            $table->index(['active', 'financial_category']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('exam_catalog');
    }
};
