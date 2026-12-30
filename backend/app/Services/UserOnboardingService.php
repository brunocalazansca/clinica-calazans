<?php

namespace App\Services;

use App\Models\MedicationMovement;
use App\Models\User;
use App\Support\CacheKeys;
use App\Support\DomainCache;
use Illuminate\Support\Facades\Hash;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Models\Role;

class UserOnboardingService
{
    public const ALLOWED_INITIAL_ROLES = ['recepcao', 'medico'];

    public function __construct(
        private readonly DomainCache $cache,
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
}
