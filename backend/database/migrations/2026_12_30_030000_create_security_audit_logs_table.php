<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (Schema::hasTable('security_audit_logs')) {
            return;
        }

        Schema::create('security_audit_logs', function (Blueprint $table): void {
            $table->uuid('id')->primary();
            $table->string('event_type', 100);
            $table->string('severity', 20)->default('info');
            $table->foreignId('user_id')->nullable()->constrained('users')->nullOnDelete();
            $table->string('ip_address', 45)->nullable();
            $table->string('user_agent', 512)->nullable();
            $table->string('route', 255)->nullable();
            $table->json('metadata')->nullable();
            $table->timestamp('created_at')->useCurrent();

            $table->index('user_id', 'idx_security_audit_logs_user_id');
            $table->index('created_at', 'idx_security_audit_logs_created_at');
            $table->index(['event_type', 'created_at'], 'idx_security_audit_logs_event_created');
            $table->index(['severity', 'created_at'], 'idx_security_audit_logs_severity_created');
            $table->index(['ip_address', 'event_type', 'created_at'], 'idx_security_audit_logs_ip_event_created');
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('security_audit_logs');
    }
};
