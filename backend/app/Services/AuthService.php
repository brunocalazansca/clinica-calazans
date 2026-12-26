<?php

namespace App\Services;

use App\Models\Patient;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Socialite\Facades\Socialite;
use Spatie\Permission\Models\Role;
use Symfony\Component\HttpFoundation\RedirectResponse;

class AuthService
{
    /**
     * @param  array{name: string, email: string, password: string, cpf?: string|null, phone?: string|null}  $data
     * @return array{user: User, token: string}
     */
    public function register(array $data): array
    {
        $user = DB::transaction(function () use ($data): User {
            $cpf = isset($data['cpf']) && trim((string) $data['cpf']) !== ''
                ? trim((string) $data['cpf'])
                : null;
            $phone = isset($data['phone']) && trim((string) $data['phone']) !== ''
                ? trim((string) $data['phone'])
                : null;

            $user = User::create([
                'name' => $data['name'],
                'email' => $data['email'],
                'password' => $data['password'],
                'cpf' => $cpf,
                'phone' => $phone,
            ]);

            // Public signups always receive only the 'paciente' role to prevent privilege escalation.
            Role::firstOrCreate(['name' => 'paciente', 'guard_name' => 'web']);
            $user->assignRole('paciente');

            $this->ensurePatientProfile($user);

            return $user;
        });

        $token = $user->createToken('spa-auth')->plainTextToken;

        return [
            'user' => $user->load(['roles.permissions', 'permissions']),
            'token' => $token,
        ];
    }

    /**
     * @return array{user: User, token: string}
     */
    public function login(string $email, string $password): array
    {
        $user = User::where('email', $email)->first();

        if (! $user || ! Hash::check($password, $user->password)) {
            throw ValidationException::withMessages([
                'email' => ['E-mail ou senha incorretos.'],
            ]);
        }

        $token = $user->createToken('spa-auth')->plainTextToken;

        return [
            'user' => $user->load(['roles.permissions', 'permissions']),
            'token' => $token,
        ];
    }

    public function googleRedirect(): RedirectResponse
    {
        /** @var \Laravel\Socialite\Two\AbstractProvider $driver */
        $driver = Socialite::driver('google');

        return $driver->stateless()->redirect();
    }

    /**
     * @return array{user: User, token: string}
     */
    public function googleCallback(): array
    {
        /** @var \Laravel\Socialite\Two\AbstractProvider $driver */
        $driver = Socialite::driver('google');
        $socialUser = $driver->stateless()->user();

        $user = User::where('google_id', $socialUser->getId())
            ->orWhere('email', $socialUser->getEmail())
            ->first();

        if (! $user) {
            $user = User::create([
                'name' => $socialUser->getName() ?: ($socialUser->getNickname() ?: 'Paciente'),
                'email' => (string) $socialUser->getEmail(),
                'google_id' => $socialUser->getId(),
                'email_verified_at' => now(),
                'password' => Str::random(32),
            ]);

            Role::firstOrCreate(['name' => 'paciente', 'guard_name' => 'web']);
            $user->assignRole('paciente');
            $this->ensurePatientProfile($user);
        } elseif (! $user->google_id) {
            $user->update(['google_id' => $socialUser->getId()]);
        }

        if ($user->hasRole('paciente')) {
            $this->ensurePatientProfile($user);
        }

        $token = $user->createToken('google-oauth')->plainTextToken;

        return [
            'user' => $user->load(['roles.permissions', 'permissions']),
            'token' => $token,
        ];
    }

    public function logout(User $user): void
    {
        $user->currentAccessToken()?->delete();
    }

    public function setupPin(User $user, string $pin, ?string $currentPassword = null): User
    {
        if ($currentPassword !== null && ! Hash::check($currentPassword, $user->password)) {
            throw ValidationException::withMessages([
                'password' => ['Senha atual incorreta.'],
            ]);
        }

        $user->update([
            'quick_pin_hash' => Hash::make($pin),
        ]);

        return $user->refresh()->load(['roles.permissions', 'permissions']);
    }

    public function verifyPin(User $user, string $pin): bool
    {
        if (empty($user->quick_pin_hash)) {
            throw ValidationException::withMessages([
                'pin' => ['Nenhum PIN rápido configurado para este usuário.'],
            ]);
        }

        if (! Hash::check($pin, $user->quick_pin_hash)) {
            throw ValidationException::withMessages([
                'pin' => ['PIN incorreto. Tente novamente.'],
            ]);
        }

        return true;
    }

    /**
     * Generates a password reset token stored hashed in password_reset_tokens.
     *
     * @return array{email: string, reset_token_issued: bool, dev_token?: string}
     */
    public function forgotPassword(string $email): array
    {
        $user = User::where('email', $email)->first();

        if (! $user) {
            return [
                'email' => $email,
                'reset_token_issued' => false,
            ];
        }

        $plainToken = Str::random(64);

        DB::table('password_reset_tokens')->updateOrInsert(
            ['email' => $user->email],
            [
                'token' => Hash::make($plainToken),
                'created_at' => now(),
            ],
        );

        $payload = [
            'email' => $user->email,
            'reset_token_issued' => true,
        ];

        if (app()->environment(['local', 'testing'])) {
            $payload['dev_token'] = $plainToken;
        }

        return $payload;
    }

    public function resetPassword(string $email, string $token, string $newPassword): void
    {
        $record = DB::table('password_reset_tokens')->where('email', $email)->first();

        if (! $record || ! Hash::check($token, (string) $record->token)) {
            throw ValidationException::withMessages([
                'token' => ['Token de recuperação inválido ou expirado.'],
            ]);
        }

        $createdAt = \Illuminate\Support\Carbon::parse($record->created_at);
        if ($createdAt->addMinutes(60)->isPast()) {
            DB::table('password_reset_tokens')->where('email', $email)->delete();
            throw ValidationException::withMessages([
                'token' => ['Token de recuperação expirado. Solicite um novo link.'],
            ]);
        }

        $user = User::where('email', $email)->first();
        if (! $user) {
            throw ValidationException::withMessages([
                'email' => ['Usuário não encontrado.'],
            ]);
        }

        $user->update(['password' => $newPassword]);
        $user->tokens()->delete();
        DB::table('password_reset_tokens')->where('email', $email)->delete();
    }

    /**
     * Ensures every `paciente` user has a linked record in `patients`.
     * If reception already created a patient with matching CPF or email (without user_id), links it.
     */
    private function ensurePatientProfile(User $user): void
    {
        if (Patient::where('user_id', $user->id)->exists()) {
            return;
        }

        $existing = null;

        if (! empty($user->cpf)) {
            $existing = Patient::whereNull('user_id')
                ->where('cpf', $user->cpf)
                ->first();
        }

        if (! $existing && ! empty($user->email)) {
            $existing = Patient::whereNull('user_id')
                ->whereRaw('LOWER(email) = ?', [strtolower($user->email)])
                ->first();
        }

        if ($existing) {
            $existing->update([
                'user_id' => $user->id,
                'email' => $existing->email ?: $user->email,
                'phone' => $existing->phone ?: $user->phone,
            ]);

            return;
        }

        Patient::create([
            'user_id' => $user->id,
            'full_name' => $user->name,
            'cpf' => $user->cpf ?: null,
            'phone' => $user->phone ?: null,
            'email' => $user->email,
        ]);
    }
}
