<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::dropIfExists('clinical_protocols');
    }

    public function down(): void
    {
        if (! Schema::hasTable('clinical_protocols')) {
            Schema::create('clinical_protocols', function (Blueprint $table): void {
                $table->uuid('id')->primary();
                $table->string('title');
                $table->string('category', 30);
                $table->string('specialty', 120)->nullable();
                $table->longText('content_template');
                $table->boolean('active')->default(true);
                $table->foreignId('created_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamps();

                $table->index(['category', 'active']);
            });
        }
    }
};
