<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('exam_catalog', function (Blueprint $table): void {
            $table->decimal('price_cash_bundle', 12, 2)->nullable()->after('price_cash');
            $table->decimal('price_card_bundle', 12, 2)->nullable()->after('price_card');
        });
    }

    public function down(): void
    {
        Schema::table('exam_catalog', function (Blueprint $table): void {
            $table->dropColumn(['price_cash_bundle', 'price_card_bundle']);
        });
    }
};
