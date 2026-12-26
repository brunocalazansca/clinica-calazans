<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Schema;
use Illuminate\Support\Str;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('patients', function (Blueprint $table): void {
            $table->string('cpf', 20)->nullable()->change();
        });

        // Backfill: create/link patient rows for any existing `paciente` users that have no patient record yet.
        $patientRoleId = DB::table('roles')->where('name', 'paciente')->value('id');
        if (! $patientRoleId) {
            return;
        }

        $orphanPatientUsers = DB::table('users')
            ->join('model_has_roles', function ($join) use ($patientRoleId): void {
                $join->on('model_has_roles.model_id', '=', 'users.id')
                    ->where('model_has_roles.role_id', '=', $patientRoleId);
            })
            ->leftJoin('patients', 'patients.user_id', '=', 'users.id')
            ->whereNull('patients.id')
            ->select(['users.id', 'users.name', 'users.email', 'users.cpf', 'users.phone'])
            ->get();

        foreach ($orphanPatientUsers as $user) {
            $existingByEmail = DB::table('patients')
                ->whereNull('user_id')
                ->whereRaw('LOWER(email) = ?', [strtolower((string) $user->email)])
                ->first();

            if ($existingByEmail) {
                DB::table('patients')
                    ->where('id', $existingByEmail->id)
                    ->update(['user_id' => $user->id, 'updated_at' => now()]);
                continue;
            }

            DB::table('patients')->insert([
                'id' => (string) Str::uuid(),
                'user_id' => $user->id,
                'full_name' => $user->name,
                'cpf' => $user->cpf ?: null,
                'phone' => $user->phone ?: null,
                'email' => $user->email,
                'created_at' => now(),
                'updated_at' => now(),
            ]);
        }
    }

    public function down(): void
    {
        Schema::table('patients', function (Blueprint $table): void {
            $table->string('cpf', 20)->nullable(false)->change();
        });
    }
};
