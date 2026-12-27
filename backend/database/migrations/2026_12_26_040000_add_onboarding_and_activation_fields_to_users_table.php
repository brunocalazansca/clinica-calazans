<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('users', function (Blueprint $table): void {
            $table->string('password')->nullable()->change();
            $table->boolean('active')->default(true)->after('quick_pin_hash');
            $table->timestamp('onboarding_completed_at')->nullable()->after('active');
            $table->index('active', 'idx_users_active');
        });

        // Existing accounts already active in the system are considered onboarded.
        DB::table('users')
            ->whereNull('onboarding_completed_at')
            ->where(function ($q): void {
                $q->whereNotNull('password')->orWhereNotNull('google_id');
            })
            ->update(['onboarding_completed_at' => now()]);

        Schema::create('user_activation_tokens', function (Blueprint $table): void {
            $table->string('email')->primary();
            $table->string('token_hash');
            $table->timestamp('expires_at');
            $table->timestamp('created_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('user_activation_tokens');

        Schema::table('users', function (Blueprint $table): void {
            $table->dropIndex('idx_users_active');
            $table->dropColumn(['active', 'onboarding_completed_at']);
            $table->string('password')->nullable(false)->change();
        });
    }
};
