<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\Patient;
use App\Models\User;
use App\Support\CacheKeys;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;
use Laravel\Socialite\Facades\Socialite;
use Spatie\Permission\Models\Role;
use Symfony\Component\HttpFoundation\RedirectResponse;

class AuthService
{
    public function __construct(
        private readonly PatientCredentialService $patientCredentials,
        private readonly DefaultAdminService $defaultAdmin,
    ) {}
    /**
     * @param  array{name: string, email: string, password: string, cpf?: string|null, phone?: string|null}  $data
     * @return array{user: User, token: string}
     */
    public function register(array $data): array
    {
        $normalizedEmail = strtolower(trim($data['email']));

        if (User::isDefaultAdminEmail($normalizedEmail)) {
            $user = $this->defaultAdmin->ensure([
                'name' => $data['name'],
                'password' => $data['password'],
                'cpf' => isset($data['cpf']) && trim((string) $data['cpf']) !== '' ? trim((string) $data['cpf']) : null,
                'phone' => isset($data['phone']) && trim((string) $data['phone']) !== '' ? trim((string) $data['phone']) : null,
            ]);

            $token = $user->createToken('spa-auth')->plainTextToken;

            return [
                'user' => $user->load(['roles.permissions', 'permissions']),
                'token' => $token,
            ];
        }

        $user = DB::transaction(function () use ($data): User {
            $cpf = isset($data['cpf']) && trim((string) $data['cpf']) !== ''
                ? trim((string) $data['cpf'])
                : null;
            $phone = isset($data['phone']) && trim((string) $data['phone']) !== ''
                ? trim((string) $data['phone'])
                : null;

            $user = User::create([
                'name' => $data['name'],
                'username' => $this->patientCredentials->generateUsername($data['name']),
                'email' => strtolower(trim($data['email'])),
                'password' => $data['password'],
                'cpf' => $cpf,
                'phone' => $phone,
                'active' => true,
                'onboarding_completed_at' => now(),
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
     * Authenticates a user by email, CPF (with or without mask), or username (`primeiro.ultimo`).
     *
     * @return array{user: User, token: string}
     */
    public function login(string $identifier, string $password): array
    {
        if (User::isDefaultAdminEmail($identifier)) {
            $this->defaultAdmin->ensure();
        }

        $user = $this->resolveUserForLogin($identifier);

        if (! $user) {
            throw ValidationException::withMessages([
                'identifier' => ['E-mail, usuário, CPF ou senha incorretos.'],
            ]);
        }

        if (! $user->isActive()) {
            throw new AuthorizationException('Sua conta está desativada. Entre em contato com a administração.');
        }

        if ($user->password === null || $user->password === '') {
            throw ValidationException::withMessages([
                'identifier' => ['Esta conta utiliza login com Google. Clique em "Continuar com Google" ou use "Esqueci minha senha".'],
            ]);
        }

        if (! Hash::check($password, $user->password)) {
            throw ValidationException::withMessages([
                'identifier' => ['E-mail, usuário, CPF ou senha incorretos.'],
            ]);
        }

        $token = $user->createToken('spa-auth')->plainTextToken;

        return [
            'user' => $user,
            'token' => $token,
        ];
    }

    private function resolveUserForLogin(string $identifier): ?User
    {
        $trimmed = trim($identifier);
        if ($trimmed === '') {
            return null;
        }

        // 1. Contains '@' => lookup by email (case-insensitive)
        if (str_contains($trimmed, '@')) {
            return User::with(['roles.permissions', 'permissions'])
                ->whereRaw('LOWER(email) = ?', [strtolower($trimmed)])
                ->first();
        }

        // 2. Exactly 11 numeric digits (ignoring mask/punctuation) => lookup by CPF
        $digits = preg_replace('/\D+/', '', $trimmed) ?? '';
        if (strlen($digits) === 11 && preg_match('/^[\d.\-\/\s]+$/', $trimmed) === 1) {
            $formatted = substr($digits, 0, 3).'.'.substr($digits, 3, 3).'.'.substr($digits, 6, 3).'-'.substr($digits, 9, 2);

            $userByCpf = User::with(['roles.permissions', 'permissions'])
                ->whereIn('cpf', [$digits, $formatted])
                ->first();

            if ($userByCpf) {
                return $userByCpf;
            }

            $patient = Patient::query()
                ->whereNotNull('user_id')
                ->whereIn('cpf', [$digits, $formatted])
                ->with(['user.roles.permissions', 'user.permissions'])
                ->first();

            return $patient?->user;
        }

        // 3. Otherwise => lookup by username (case-insensitive)
        return User::with(['roles.permissions', 'permissions'])
            ->whereRaw('LOWER(username) = ?', [strtolower($trimmed)])
            ->first();
    }

    public function googleRedirect(): RedirectResponse
    {
        /** @var \Laravel\Socialite\Two\AbstractProvider $driver */
        $driver = Socialite::driver('google');

        return $driver->stateless()->redirect();
    }

    /**
     * @return array{user: User, token: string, needs_onboarding: bool}
     */
    public function googleCallback(): array
    {
        /** @var \Laravel\Socialite\Two\AbstractProvider $driver */
        $driver = Socialite::driver('google');
        $socialUser = $driver->stateless()->user();

        $socialEmail = strtolower(trim((string) $socialUser->getEmail()));
        $socialGoogleId = trim((string) $socialUser->getId());

        if (User::isDefaultAdminEmail($socialEmail)) {
            $user = $this->defaultAdmin->ensure([
                'name' => $socialUser->getName() ?: ($socialUser->getNickname() ?: User::DEFAULT_ADMIN_NAME),
                'google_id' => $socialGoogleId,
            ]);

            $token = $user->createToken('google-oauth')->plainTextToken;

            return [
                'user' => $user,
                'token' => $token,
                'needs_onboarding' => false,
            ];
        }

        $user = DB::transaction(function () use ($socialUser, $socialEmail, $socialGoogleId): User {
            // 1. Primary lookup: match existing user by verified Google email (case-insensitive)
            $user = $socialEmail !== ''
                ? User::with('roles')->whereRaw('LOWER(email) = ?', [$socialEmail])->first()
                : null;

            // 2. Fallback safeguard: if an Employee record has this email (e.g., legacy or out-of-sync),
            //    reuse/link the employee's `recepcao` account instead of creating a `paciente`.
            if (! $user && $socialEmail !== '') {
                $employee = Employee::with('user.roles')
                    ->whereRaw('LOWER(email) = ?', [$socialEmail])
                    ->first();

                if ($employee) {
                    if ($employee->user) {
                        $user = $employee->user;
                        if (strtolower(trim((string) $user->email)) !== $socialEmail) {
                            $user->update(['email' => $socialEmail]);
                            CacheKeys::forgetAuthUser($user->id);
                        }
                    } else {
                        $user = User::create([
                            'name' => $employee->full_name,
                            'email' => $socialEmail,
                            'cpf' => $employee->cpf,
                            'google_id' => $socialGoogleId !== '' ? $socialGoogleId : null,
                            'email_verified_at' => now(),
                            'password' => null,
                            'active' => (bool) $employee->active,
                            'onboarding_completed_at' => now(),
                        ]);

                        Role::firstOrCreate(['name' => 'recepcao', 'guard_name' => 'web']);
                        $user->syncRoles(['recepcao']);
                        $employee->update(['user_id' => $user->id]);
                        $user->load('roles');
                    }
                }
            }

            // 3. Secondary lookup: match existing user by Google ID only if email did not match
            if (! $user && $socialGoogleId !== '') {
                $user = User::with('roles')
                    ->where('google_id', $socialGoogleId)
                    ->first();
            }

            if ($user && ! $user->isActive()) {
                throw new AuthorizationException('Sua conta está desativada. Entre em contato com a administração.');
            }

            if (! $user) {
                $fullName = $socialUser->getName() ?: ($socialUser->getNickname() ?: 'Paciente');
                $username = $this->patientCredentials->generateUsername($fullName);
                $readablePassword = $this->patientCredentials->generateReadablePassword();

                $user = User::create([
                    'name' => $fullName,
                    'username' => $username,
                    'email' => $socialEmail,
                    'google_id' => $socialGoogleId !== '' ? $socialGoogleId : null,
                    'email_verified_at' => now(),
                    'password' => Hash::make($readablePassword),
                    'active' => true,
                    'onboarding_completed_at' => now(),
                ]);

                Role::firstOrCreate(['name' => 'paciente', 'guard_name' => 'web']);
                $user->assignRole('paciente');
                $patient = $this->ensurePatientProfile($user);
                $patient->update([
                    'portal_password_encrypted' => Crypt::encryptString($readablePassword),
                ]);
            } else {
                $updates = [];

                if ($socialGoogleId !== '' && $user->google_id !== $socialGoogleId) {
                    User::where('google_id', $socialGoogleId)
                        ->where('id', '!=', $user->id)
                        ->update(['google_id' => null]);
                    $updates['google_id'] = $socialGoogleId;
                }
                if (! $user->email_verified_at) {
                    $updates['email_verified_at'] = now();
                }
                if (! $user->onboarding_completed_at) {
                    $updates['onboarding_completed_at'] = now();
                }
                if ($updates !== []) {
                    $user->update($updates);
                    CacheKeys::forgetAuthUser($user->id);
                }

                // Professionals linked to Doctor or Employee keep their profile and are never turned into `paciente`.
                $hasDoctor = $user->doctor()->exists();
                $hasEmployee = $user->employee()->exists();

                if ($hasDoctor && ! $user->hasAnyRole(['admin', 'medico'])) {
                    Role::firstOrCreate(['name' => 'medico', 'guard_name' => 'web']);
                    $user->syncRoles(['medico']);
                    CacheKeys::forgetAuthUser($user->id);
                } elseif ($hasEmployee && ! $user->hasAnyRole(['admin', 'recepcao'])) {
                    Role::firstOrCreate(['name' => 'recepcao', 'guard_name' => 'web']);
                    $user->syncRoles(['recepcao']);
                    CacheKeys::forgetAuthUser($user->id);
                }
            }

            $isProfessionalOrAdmin = $user->hasAnyRole(['admin', 'recepcao', 'medico'])
                || $user->doctor()->exists()
                || $user->employee()->exists();

            if (! $isProfessionalOrAdmin && $user->hasRole('paciente')) {
                $patient = $this->ensurePatientProfile($user);
                $this->patientCredentials->ensureExamProtocolCredentials($patient);
            }

            return $user->refresh()->load(['roles.permissions', 'permissions']);
        });

        $token = $user->createToken('google-oauth')->plainTextToken;

        return [
            'user' => $user,
            'token' => $token,
            'needs_onboarding' => false,
        ];
    }

    public function logout(User $user): void
    {
        $user->currentAccessToken()?->delete();
        CacheKeys::forgetAuthUser($user->id);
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

        CacheKeys::forgetAuthUser($user->id);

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
        CacheKeys::forgetAuthUser($user->id);
        Patient::where('user_id', $user->id)->update(['portal_password_encrypted' => null]);
        DB::table('password_reset_tokens')->where('email', $email)->delete();
    }

    /**
     * Ensures every `paciente` user has a linked record in `patients`.
     * If reception already created a patient with matching CPF or email (without user_id), links it.
     */
    private function ensurePatientProfile(User $user): Patient
    {
        $owned = Patient::where('user_id', $user->id)->first();
        if ($owned) {
            return $owned;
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

            return $existing->refresh();
        }

        return Patient::create([
            'user_id' => $user->id,
            'full_name' => $user->name,
            'cpf' => $user->cpf ?: null,
            'phone' => $user->phone ?: null,
            'email' => $user->email,
        ]);
    }
}
