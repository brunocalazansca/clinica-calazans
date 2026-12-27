<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('medications', function (Blueprint $table) {
            $table->boolean('is_internal_use')->default(false)->after('active');
            $table->index(['active', 'is_internal_use'], 'medications_active_internal_use_idx');
        });

        Schema::table('medication_movements', function (Blueprint $table) {
            $table->boolean('is_internal_use')->default(false)->after('type');
            $table->index(['is_internal_use', 'movement_at'], 'medication_movements_internal_use_at_idx');
        });
    }

    public function down(): void
    {
        Schema::table('medication_movements', function (Blueprint $table) {
            $table->dropIndex('medication_movements_internal_use_at_idx');
            $table->dropColumn('is_internal_use');
        });

        Schema::table('medications', function (Blueprint $table) {
            $table->dropIndex('medications_active_internal_use_idx');
            $table->dropColumn('is_internal_use');
        });
    }
};
