<?php

namespace App\Services;

use App\Models\User;
use App\Support\CacheKeys;
use App\Support\DomainCache;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Models\Role;

class UserOnboardingService
{
    public const ALLOWED_INITIAL_ROLES = ['recepcao', 'medico'];

    public const ACTIVATION_TTL_HOURS = 48;

    public function __construct(
        private readonly DomainCache $cache,
    ) {}

    /**
     * Pre-registers a professional (`recepcao` or `medico` ONLY — rejects `admin`)
     * with `password = null` and issues a 48h hashed activation link.
     *
     * @return array{user: User, activation_url: string, activation_token: string, expires_at: string}
     */
    public function preRegisterProfessional(
        string $name,
        string $email,
        string $role,
        ?string $cpf = null,
        ?string $phone = null,
    ): array {
        $normalizedRole = strtolower(trim($role));

        if (! in_array($normalizedRole, self::ALLOWED_INITIAL_ROLES, true)) {
            throw ValidationException::withMessages([
                'role' => ['O pré-cadastro aceita apenas os perfis Recepção ou Médico.'],
            ]);
        }

        $normalizedEmail = strtolower(trim($email));

        if (User::whereRaw('LOWER(email) = ?', [$normalizedEmail])->exists()) {
            throw ValidationException::withMessages([
                'email' => ['Já existe uma conta cadastrada com este e-mail.'],
            ]);
        }

        $user = User::create([
            'name' => trim($name),
            'email' => $normalizedEmail,
            'cpf' => $cpf && trim($cpf) !== '' ? trim($cpf) : null,
            'phone' => $phone && trim($phone) !== '' ? trim($phone) : null,
            'password' => null,
            'active' => true,
            'onboarding_completed_at' => null,
        ]);

        Role::firstOrCreate(['name' => $normalizedRole, 'guard_name' => 'web']);
        $user->syncRoles([$normalizedRole]);

        $invite = $this->issueActivationLink($user);

        return array_merge(['user' => $user->load('roles')], $invite);
    }

    /**
     * Generates a fresh 48h hashed activation token for a user.
     *
     * @return array{activation_url: string, activation_token: string, expires_at: string}
     */
    public function issueActivationLink(User $user): array
    {
        if (! $user->isActive()) {
            throw ValidationException::withMessages([
                'user' => ['Não é possível gerar link de ativação para uma conta desativada.'],
            ]);
        }

        if (empty($user->email)) {
            throw ValidationException::withMessages([
                'email' => ['Este usuário não possui e-mail cadastrado para link de ativação.'],
            ]);
        }

        $plainToken = Str::random(64);
        $expiresAt = now()->addHours(self::ACTIVATION_TTL_HOURS);

        DB::table('user_activation_tokens')->updateOrInsert(
            ['email' => strtolower($user->email)],
            [
                'token_hash' => Hash::make($plainToken),
                'expires_at' => $expiresAt,
                'created_at' => now(),
            ],
        );

        $frontendUrl = rtrim((string) config('app.frontend_url', env('FRONTEND_URL', 'http://localhost:5173')), '/');
        $activationUrl = sprintf(
            '%s/complete-registration?token=%s&email=%s',
            $frontendUrl,
            urlencode($plainToken),
            urlencode($user->email),
        );

        return [
            'activation_url' => $activationUrl,
            'activation_token' => $plainToken,
            'expires_at' => $expiresAt->toIso8601String(),
        ];
    }

    /**
     * Mode 1: Activation link flow (unauthenticated). Validates email + token + 48h expiry,
     * sets password, CPF, phone, quick PIN, marks onboarding complete, consumes token and issues Sanctum token.
     *
     * @param  array{email: string, token: string, password: string, cpf: string, phone: string, quick_pin: string}  $data
     * @return array{user: User, token: string}
     */
    public function completeViaActivationLink(array $data): array
    {
        $email = strtolower(trim($data['email']));

        $record = DB::table('user_activation_tokens')
            ->where('email', $email)
            ->first();

        if (! $record || ! Hash::check($data['token'], (string) $record->token_hash)) {
            throw ValidationException::withMessages([
                'token' => ['Link de ativação inválido ou já utilizado. Solicite um novo link à administração.'],
            ]);
        }

        if (Carbon::parse($record->expires_at)->isPast()) {
            DB::table('user_activation_tokens')->where('email', $email)->delete();
            throw ValidationException::withMessages([
                'token' => ['Este link de ativação expirou. Solicite um novo link à administração.'],
            ]);
        }

        /** @var User|null $user */
        $user = User::with('roles')->whereRaw('LOWER(email) = ?', [$email])->first();
        if (! $user) {
            throw ValidationException::withMessages([
                'email' => ['Usuário não encontrado para este link de ativação.'],
            ]);
        }

        if (! $user->isActive()) {
            throw new AuthorizationException('Sua conta está desativada. Entre em contato com a administração.');
        }

        $completedUser = DB::transaction(function () use ($user, $data, $email): User {
            $user->update([
                'password' => $data['password'],
                'cpf' => trim($data['cpf']),
                'phone' => trim($data['phone']),
                'quick_pin_hash' => Hash::make($data['quick_pin']),
                'onboarding_completed_at' => now(),
                'email_verified_at' => $user->email_verified_at ?? now(),
            ]);

            DB::table('user_activation_tokens')->where('email', $email)->delete();

            return $user->refresh()->load(['roles.permissions', 'permissions']);
        });

        $this->cache->bumpMany([DomainCache::DOMAIN_DOCTORS, DomainCache::DOMAIN_EMPLOYEES]);
        CacheKeys::forgetAuthUser($completedUser->id);

        $token = $completedUser->createToken('spa-auth')->plainTextToken;

        return [
            'user' => $completedUser,
            'token' => $token,
        ];
    }

    /**
     * Mode 2: Post-Google OAuth flow (already authenticated via Sanctum).
     * Requires only pending profile fields (CPF, phone, quick PIN) and marks onboarding complete.
     *
     * @param  array{cpf: string, phone: string, quick_pin: string}  $data
     */
    public function completeForAuthenticatedUser(User $user, array $data): User
    {
        if (! $user->isActive()) {
            throw new AuthorizationException('Sua conta está desativada. Entre em contato com a administração.');
        }

        $updated = DB::transaction(function () use ($user, $data): User {
            $user->update([
                'cpf' => trim($data['cpf']),
                'phone' => trim($data['phone']),
                'quick_pin_hash' => Hash::make($data['quick_pin']),
                'onboarding_completed_at' => now(),
            ]);

            DB::table('user_activation_tokens')
                ->where('email', strtolower($user->email))
                ->delete();

            return $user->refresh()->load(['roles.permissions', 'permissions']);
        });

        $this->cache->bumpMany([DomainCache::DOMAIN_DOCTORS, DomainCache::DOMAIN_EMPLOYEES]);
        CacheKeys::forgetAuthUser($updated->id);

        return $updated;
    }
}
