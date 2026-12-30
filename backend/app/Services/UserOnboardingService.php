<?php

namespace App\Services;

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

        if (User::whereRaw('LOWER(email) = ?', [$normalizedEmail])->exists()) {
            throw ValidationException::withMessages([
                'email' => ['Já existe uma conta cadastrada com este e-mail.'],
            ]);
        }

        $normalizedPassword = $password !== null && trim($password) !== ''
            ? $password
            : null;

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
        CacheKeys::forgetAuthUser($user->id);

        return $user->load('roles');
    }
}
