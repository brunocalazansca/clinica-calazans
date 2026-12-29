<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('clinical_documents', function (Blueprint $table): void {
            $table->string('type', 60)->change();
        });
    }

    public function down(): void
    {
        Schema::table('clinical_documents', function (Blueprint $table): void {
            $table->string('type', 30)->change();
        });
    }
};
