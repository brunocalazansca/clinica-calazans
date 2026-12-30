<?php

namespace App\Services;

use App\Logging\SensitiveDataSanitizerProcessor;
use App\Models\MedicationMovement;
use App\Models\SecurityAuditLog;
use App\Models\User;
use App\Support\CacheKeys;
use App\Support\DomainCache;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Models\Role;

class UserOnboardingService
{
    public const ALLOWED_INITIAL_ROLES = ['recepcao', 'medico'];

    public const ACTIVATION_TOKEN_TTL_HOURS = 48;

    public function __construct(
        private readonly DomainCache $cache,
        private readonly SecurityAuditService $securityAudit,
    ) {}

    /**
     * Registers a professional account directly from the administrator area
     * (`recepcao` or `medico` ONLY — rejects `admin`) with complete personal data,
     * quick PIN and password so the user can sign in with email/password or Google OAuth.
     */
    public function registerProfessional(
        string $name,
        string $email,
        string $role,
        string $cpf,
        string $phone,
        string $quickPin,
        string $password,
    ): User {
        $normalizedRole = strtolower(trim($role));

        if (! in_array($normalizedRole, self::ALLOWED_INITIAL_ROLES, true)) {
            throw ValidationException::withMessages([
                'role' => ['O cadastro aceita apenas os perfis Técnico(a) de Laboratório ou Médico.'],
            ]);
        }

        $normalizedEmail = strtolower(trim($email));
        $normalizedPassword = trim($password) !== '' ? $password : null;

        /** @var User|null $existing */
        $existing = User::with(['roles', 'patient'])
            ->whereRaw('LOWER(email) = ?', [$normalizedEmail])
            ->first();

        if ($existing) {
            if (! $this->isEmptyPatientOnlyUser($existing)) {
                throw ValidationException::withMessages([
                    'email' => ['Já existe uma conta cadastrada com este e-mail.'],
                ]);
            }

            if ($existing->patient) {
                $existing->patient->delete();
                $this->cache->bump(DomainCache::DOMAIN_PATIENTS);
            }

            $existing->update([
                'name' => trim($name),
                'email' => $normalizedEmail,
                'cpf' => trim($cpf),
                'phone' => trim($phone),
                'password' => $normalizedPassword,
                'quick_pin_hash' => Hash::make(trim($quickPin)),
                'active' => true,
                'email_verified_at' => $existing->email_verified_at ?? now(),
                'onboarding_completed_at' => now(),
            ]);

            Role::firstOrCreate(['name' => $normalizedRole, 'guard_name' => 'web']);
            $existing->syncRoles([$normalizedRole]);

            $this->cache->bumpMany([DomainCache::DOMAIN_DOCTORS, DomainCache::DOMAIN_EMPLOYEES]);
            CacheKeys::forgetDoctors();
            CacheKeys::forgetAuthUser($existing->id);

            return $existing->refresh()->load('roles');
        }

        $user = User::create([
            'name' => trim($name),
            'email' => $normalizedEmail,
            'cpf' => trim($cpf),
            'phone' => trim($phone),
            'password' => $normalizedPassword,
            'quick_pin_hash' => Hash::make(trim($quickPin)),
            'active' => true,
            'email_verified_at' => now(),
            'onboarding_completed_at' => now(),
        ]);

        Role::firstOrCreate(['name' => $normalizedRole, 'guard_name' => 'web']);
        $user->syncRoles([$normalizedRole]);

        $this->cache->bumpMany([DomainCache::DOMAIN_DOCTORS, DomainCache::DOMAIN_EMPLOYEES]);
        CacheKeys::forgetDoctors();
        CacheKeys::forgetAuthUser($user->id);

        return $user->load('roles');
    }

    /**
     * Synchronizes a professional's linked User account when editing a Doctor or Employee,
     * keeping `users.email` in sync (and clearing stale `google_id` when the email changes)
     * so Google OAuth always logs into the same professional user and role instead of creating
     * a new `paciente` account.
     */
    public function syncProfessionalUser(
        ?User $currentUser,
        string $defaultRole,
        ?string $email = null,
        ?string $fullName = null,
        ?string $cpf = null,
        bool $defaultActive = true,
    ): ?User {
        $normalizedRole = strtolower(trim($defaultRole));
        $normalizedEmail = $email !== null && trim($email) !== ''
            ? strtolower(trim($email))
            : null;
        $trimmedName = $fullName !== null && trim($fullName) !== ''
            ? trim($fullName)
            : null;
        $trimmedCpf = $cpf !== null && trim($cpf) !== ''
            ? trim($cpf)
            : null;

        if ($currentUser !== null) {
            $updates = [];

            if ($trimmedName !== null && $trimmedName !== $currentUser->name) {
                $updates['name'] = $trimmedName;
            }

            if ($trimmedCpf !== null && $trimmedCpf !== (string) $currentUser->cpf) {
                $updates['cpf'] = $trimmedCpf;
            }

            if ($normalizedEmail !== null) {
                $previousEmail = strtolower(trim((string) $currentUser->email));

                if ($normalizedEmail !== $previousEmail) {
                    /** @var User|null $conflicting */
                    $conflicting = User::with(['roles', 'patient'])
                        ->whereRaw('LOWER(email) = ?', [$normalizedEmail])
                        ->where('id', '!=', $currentUser->id)
                        ->first();

                    $inheritedGoogleId = null;

                    if ($conflicting) {
                        if (! $this->isEmptyPatientOnlyUser($conflicting)) {
                            throw ValidationException::withMessages([
                                'email' => ['Já existe outra conta cadastrada com este e-mail.'],
                            ]);
                        }

                        $inheritedGoogleId = $conflicting->google_id;
                        if ($conflicting->patient) {
                            $conflicting->patient->delete();
                            $this->cache->bump(DomainCache::DOMAIN_PATIENTS);
                        }
                        $conflicting->tokens()->delete();
                        $conflicting->syncRoles([]);
                        $conflicting->delete();
                        CacheKeys::forgetAuthUser($conflicting->id);
                    }

                    $updates['email'] = $normalizedEmail;
                    // Reset stale Google UID from the old email (or carry over the new email's UID if an empty patient existed).
                    $updates['google_id'] = $inheritedGoogleId;
                    $updates['email_verified_at'] = $currentUser->email_verified_at ?? now();
                    $updates['onboarding_completed_at'] = $currentUser->onboarding_completed_at ?? now();
                }
            }

            if ($updates !== []) {
                $currentUser->update($updates);
            }

            if (! $currentUser->hasAnyRole(['admin', 'recepcao', 'medico'])) {
                Role::firstOrCreate(['name' => $normalizedRole, 'guard_name' => 'web']);
                $currentUser->syncRoles([$normalizedRole]);
            } elseif ($currentUser->hasRole('paciente')) {
                $currentUser->removeRole('paciente');
            }

            $this->cache->bumpMany([DomainCache::DOMAIN_DOCTORS, DomainCache::DOMAIN_EMPLOYEES]);
            CacheKeys::forgetDoctors();
            CacheKeys::forgetAuthUser($currentUser->id);

            return $currentUser->refresh()->load('roles');
        }

        if ($normalizedEmail === null) {
            return null;
        }

        /** @var User|null $existing */
        $existing = User::with(['roles', 'patient'])
            ->whereRaw('LOWER(email) = ?', [$normalizedEmail])
            ->first();

        if ($existing) {
            if (! $this->isEmptyPatientOnlyUser($existing)) {
                throw ValidationException::withMessages([
                    'email' => ['Já existe outra conta cadastrada com este e-mail.'],
                ]);
            }

            if ($existing->patient) {
                $existing->patient->delete();
                $this->cache->bump(DomainCache::DOMAIN_PATIENTS);
            }

            $existing->update([
                'name' => $trimmedName ?? $existing->name,
                'email' => $normalizedEmail,
                'cpf' => $trimmedCpf ?? $existing->cpf,
                'active' => $defaultActive,
                'email_verified_at' => $existing->email_verified_at ?? now(),
                'onboarding_completed_at' => now(),
            ]);

            Role::firstOrCreate(['name' => $normalizedRole, 'guard_name' => 'web']);
            $existing->syncRoles([$normalizedRole]);

            $this->cache->bumpMany([DomainCache::DOMAIN_DOCTORS, DomainCache::DOMAIN_EMPLOYEES]);
            CacheKeys::forgetDoctors();
            CacheKeys::forgetAuthUser($existing->id);

            return $existing->refresh()->load('roles');
        }

        $user = User::create([
            'name' => $trimmedName ?? 'Profissional',
            'email' => $normalizedEmail,
            'cpf' => $trimmedCpf,
            'password' => null,
            'active' => $defaultActive,
            'email_verified_at' => now(),
            'onboarding_completed_at' => now(),
        ]);

        Role::firstOrCreate(['name' => $normalizedRole, 'guard_name' => 'web']);
        $user->syncRoles([$normalizedRole]);

        $this->cache->bumpMany([DomainCache::DOMAIN_DOCTORS, DomainCache::DOMAIN_EMPLOYEES]);
        CacheKeys::forgetDoctors();
        CacheKeys::forgetAuthUser($user->id);

        return $user->load('roles');
    }

    /**
     * Returns true ONLY when the user is a standalone `paciente` account with no staff/doctor/admin
     * link and zero clinical or financial history (e.g. an accidental account created by clicking
     * Google login before the administrator registered/updated the professional's email).
     */
    private function isEmptyPatientOnlyUser(User $candidate): bool
    {
        if (User::isDefaultAdminEmail($candidate->email)) {
            return false;
        }

        if ($candidate->hasAnyRole(['admin', 'recepcao', 'medico'])) {
            return false;
        }

        if ($candidate->doctor()->exists() || $candidate->employee()->exists()) {
            return false;
        }

        $patient = $candidate->patient;
        if (! $patient) {
            return true;
        }

        $hasHistory = $patient->appointments()->exists()
            || $patient->examResults()->exists()
            || $patient->financialTransactions()->exists()
            || $patient->queueEntries()->exists()
            || $patient->clinicalVisits()->exists()
            || $patient->clinicalDocuments()->exists()
            || MedicationMovement::where('patient_id', $patient->id)->exists();

        return ! $hasHistory;
    }

    /**
     * Issues a single-use professional activation token valid for 48 hours,
     * storing ONLY its SHA-256 hex digest in `user_activation_tokens`.
     */
    public function issueActivationToken(User $user): string
    {
        $canonicalEmail = strtolower(trim((string) $user->email));
        if ($canonicalEmail === '') {
            throw ValidationException::withMessages([
                'email' => ['O profissional precisa possuir e-mail válido para emissão de link de ativação.'],
            ]);
        }

        $plainToken = Str::random(64);
        $now = now();

        DB::table('user_activation_tokens')
            ->whereRaw('LOWER(email) = ?', [$canonicalEmail])
            ->delete();

        DB::table('user_activation_tokens')->insert([
            'email' => $canonicalEmail,
            'token_hash' => hash('sha256', $plainToken),
            'expires_at' => $now->copy()->addHours(self::ACTIVATION_TOKEN_TTL_HOURS),
            'created_at' => $now,
        ]);

        return $plainToken;
    }

    /**
     * Validates and consumes a single-use professional activation token (48h TTL, constant-time `hash_equals`),
     * deleting the token immediately upon consumption and revoking any prior sessions.
     */
    public function consumeActivationToken(
        string $email,
        string $plainToken,
        string $newPassword,
        ?string $quickPin = null,
    ): User {
        $normalizedEmail = strtolower(trim($email));
        $incomingHash = hash('sha256', $plainToken);

        $record = DB::table('user_activation_tokens')
            ->whereRaw('LOWER(email) = ?', [$normalizedEmail])
            ->first();

        if (! $record) {
            hash_equals(hash('sha256', 'invalid-activation-placeholder'), $incomingHash);
            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_ACTIVATION_TOKEN_FAILED,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: [
                    'email_hint' => SensitiveDataSanitizerProcessor::maskIdentifier($normalizedEmail),
                    'reason' => 'token_not_found',
                ],
            );

            throw ValidationException::withMessages([
                'token' => ['Link de ativação inválido ou expirado.'],
            ]);
        }

        if (Carbon::parse($record->expires_at)->isPast()) {
            DB::table('user_activation_tokens')->where('email', $record->email)->delete();
            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_ACTIVATION_TOKEN_FAILED,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: [
                    'email_hint' => SensitiveDataSanitizerProcessor::maskIdentifier($normalizedEmail),
                    'reason' => 'token_expired',
                ],
            );

            throw ValidationException::withMessages([
                'token' => ['Link de ativação expirado (validade de 48 horas). Solicite um novo convite ao administrador.'],
            ]);
        }

        if (! hash_equals((string) $record->token_hash, $incomingHash)) {
            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_ACTIVATION_TOKEN_FAILED,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: [
                    'email_hint' => SensitiveDataSanitizerProcessor::maskIdentifier($normalizedEmail),
                    'reason' => 'token_mismatch',
                ],
            );

            throw ValidationException::withMessages([
                'token' => ['Link de ativação inválido ou expirado.'],
            ]);
        }

        $user = User::whereRaw('LOWER(email) = ?', [$normalizedEmail])->first();
        if (! $user || ! $user->isActive()) {
            DB::table('user_activation_tokens')->where('email', $record->email)->delete();

            throw ValidationException::withMessages([
                'token' => ['Conta profissional não encontrada ou desativada.'],
            ]);
        }

        return DB::transaction(function () use ($record, $user, $newPassword, $quickPin): User {
            DB::table('user_activation_tokens')->where('email', $record->email)->delete();

            $updates = [
                'password' => $newPassword,
                'email_verified_at' => $user->email_verified_at ?? now(),
                'onboarding_completed_at' => now(),
            ];

            if ($quickPin !== null && trim($quickPin) !== '') {
                $updates['quick_pin_hash'] = Hash::make(trim($quickPin));
            }

            $user->update($updates);
            $user->tokens()->delete();
            CacheKeys::forgetAuthUser($user->id);

            return $user->refresh()->load(['roles.permissions', 'permissions']);
        });
    }
}
