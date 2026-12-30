<?php

namespace App\Services;

use App\Logging\SensitiveDataSanitizerProcessor;
use App\Models\Employee;
use App\Models\Patient;
use App\Models\SecurityAuditLog;
use App\Models\User;
use App\Support\CacheKeys;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Http\Request;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\Cache;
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
    public const PASSWORD_RESET_TTL_MINUTES = 30;

    public const OAUTH_STATE_COOKIE = 'calazans_oauth_state';

    public const OAUTH_STATE_TTL_MINUTES = 10;

    public function __construct(
        private readonly PatientCredentialService $patientCredentials,
        private readonly DefaultAdminService $defaultAdmin,
        private readonly SecurityAuditService $securityAudit,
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
            $this->securityAudit->recordLoginFailure($identifier, 'user_not_found');

            throw ValidationException::withMessages([
                'identifier' => ['E-mail, usuário, CPF ou senha incorretos.'],
            ]);
        }

        if (! $user->isActive()) {
            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_LOGIN_BLOCKED_INACTIVE,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: [
                    'identifier_hint' => SensitiveDataSanitizerProcessor::maskIdentifier($identifier),
                    'source' => 'password_login',
                ],
                actor: $user,
            );

            throw new AuthorizationException('Sua conta está desativada. Entre em contato com a administração.');
        }

        if ($user->password === null || $user->password === '') {
            $this->securityAudit->recordLoginFailure($identifier, 'oauth_only_account', $user);

            throw ValidationException::withMessages([
                'identifier' => ['Esta conta utiliza login com Google. Clique em "Continuar com Google" ou use "Esqueci minha senha".'],
            ]);
        }

        if (! Hash::check($password, $user->password)) {
            $this->securityAudit->recordLoginFailure($identifier, 'invalid_password', $user);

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

    /**
     * Generates a cryptographically signed, single-use OAuth CSRF state token bound
     * to an HttpOnly SameSite=Lax browser cookie with a 10-minute TTL.
     *
     * @return array{state: string, cookie_hash: string}
     */
    public function issueOAuthState(): array
    {
        $nonce = Str::random(48);
        $cookieHash = hash('sha256', $nonce);
        $expiresAt = now()->addMinutes(self::OAUTH_STATE_TTL_MINUTES);

        Cache::put('oauth_state:'.$cookieHash, true, $expiresAt);

        $state = Crypt::encryptString((string) json_encode([
            'nonce' => $nonce,
            'exp' => $expiresAt->getTimestamp(),
        ]));

        return [
            'state' => $state,
            'cookie_hash' => $cookieHash,
        ];
    }

    /**
     * Verifies OAuth CSRF state signature, 10-minute expiration, constant-time browser
     * cookie binding (`hash_equals`), and single-use replay protection.
     */
    public function verifyOAuthState(Request $request): void
    {
        $stateParam = trim((string) $request->query('state', ''));
        $cookieHash = trim((string) $request->cookie(self::OAUTH_STATE_COOKIE, ''));

        if ($stateParam === '' || $cookieHash === '') {
            $this->failOAuthState('missing_state_or_cookie', $request);
        }

        try {
            /** @var mixed $decoded */
            $decoded = json_decode(Crypt::decryptString($stateParam), true);
        } catch (DecryptException) {
            $decoded = null;
        }

        if (! is_array($decoded) || empty($decoded['nonce']) || empty($decoded['exp'])) {
            $this->failOAuthState('invalid_state_signature', $request);
        }

        if ((int) $decoded['exp'] < now()->getTimestamp()) {
            $expectedExpiredHash = hash('sha256', (string) $decoded['nonce']);
            Cache::forget('oauth_state:'.$expectedExpiredHash);
            $this->failOAuthState('expired_state', $request);
        }

        $expectedHash = hash('sha256', (string) $decoded['nonce']);
        if (! hash_equals($expectedHash, $cookieHash)) {
            $this->failOAuthState('browser_cookie_mismatch', $request);
        }

        if (Cache::pull('oauth_state:'.$expectedHash) !== true) {
            $this->failOAuthState('replayed_or_unknown_state', $request);
        }
    }

    private function failOAuthState(string $reason, Request $request): never
    {
        $this->securityAudit->record(
            eventType: SecurityAuditService::EVENT_OAUTH_STATE_FAILED,
            severity: SecurityAuditLog::SEVERITY_WARNING,
            metadata: ['reason' => $reason],
            request: $request,
        );

        throw new AuthorizationException(
            'Sessão de autenticação inválida ou expirada. Inicie o login com Google novamente.',
        );
    }

    public function googleRedirect(): RedirectResponse
    {
        /** @var \Laravel\Socialite\Two\AbstractProvider $driver */
        $driver = Socialite::driver('google');
        $issued = $this->issueOAuthState();

        $req = app()->bound('request') ? request() : null;
        $forwardedProto = strtolower(trim(explode(',', (string) $req?->header('X-Forwarded-Proto', ''))[0] ?? ''));
        $secureCookie = app()->isProduction() || (bool) $req?->isSecure() || $forwardedProto === 'https';

        $response = $driver->stateless()->with(['state' => $issued['state']])->redirect();
        $response->headers->setCookie(cookie(
            name: self::OAUTH_STATE_COOKIE,
            value: $issued['cookie_hash'],
            minutes: self::OAUTH_STATE_TTL_MINUTES,
            path: '/api/auth/google',
            domain: null,
            secure: $secureCookie,
            httpOnly: true,
            raw: false,
            sameSite: 'lax',
        ));

        return $response;
    }

    /**
     * @return array{user: User, token: string, needs_onboarding: bool}
     */
    public function googleCallback(?Request $request = null): array
    {
        $this->verifyOAuthState($request ?? request());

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
                $this->securityAudit->record(
                    eventType: SecurityAuditService::EVENT_LOGIN_BLOCKED_INACTIVE,
                    severity: SecurityAuditLog::SEVERITY_WARNING,
                    metadata: ['source' => 'google_oauth'],
                    actor: $user,
                );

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
        if ($currentPassword !== null && ! Hash::check($currentPassword, (string) $user->password)) {
            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_PIN_FAILED,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: ['reason' => 'invalid_current_password_on_setup'],
                actor: $user,
            );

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
            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_PIN_FAILED,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: ['reason' => 'pin_not_configured'],
                actor: $user,
            );

            throw ValidationException::withMessages([
                'pin' => ['Nenhum PIN rápido configurado para este usuário.'],
            ]);
        }

        if (! Hash::check($pin, $user->quick_pin_hash)) {
            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_PIN_FAILED,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: ['reason' => 'invalid_pin'],
                actor: $user,
            );

            throw ValidationException::withMessages([
                'pin' => ['PIN incorreto. Tente novamente.'],
            ]);
        }

        return true;
    }

    /**
     * Generates a single-use password reset token stored ONLY as a SHA-256 hex digest
     * (`hash('sha256', $plainToken)`) with a strict 30-minute TTL and a generic anti-enumeration response.
     *
     * @return array{email: string, dev_token?: string}
     */
    public function forgotPassword(string $email): array
    {
        $normalizedEmail = strtolower(trim($email));
        $user = User::whereRaw('LOWER(email) = ?', [$normalizedEmail])->first();

        $payload = [
            'email' => $normalizedEmail,
        ];

        if (! $user || ! $user->isActive()) {
            // Perform equivalent SHA-256 work and return identical generic payload to prevent account enumeration.
            hash('sha256', Str::random(64));

            return $payload;
        }

        $plainToken = Str::random(64);
        $canonicalEmail = strtolower((string) $user->email);

        DB::table('password_reset_tokens')->whereRaw('LOWER(email) = ?', [$canonicalEmail])->delete();
        DB::table('password_reset_tokens')->insert([
            'email' => $canonicalEmail,
            'token' => hash('sha256', $plainToken),
            'created_at' => now(),
        ]);

        $this->securityAudit->record(
            eventType: SecurityAuditService::EVENT_PASSWORD_RESET_REQUESTED,
            severity: SecurityAuditLog::SEVERITY_INFO,
            metadata: [
                'email_hint' => SensitiveDataSanitizerProcessor::maskIdentifier($canonicalEmail),
                'expires_in_minutes' => $this->passwordResetTtlMinutes(),
            ],
            actor: $user,
        );

        if (app()->environment(['local', 'testing'])) {
            $payload['dev_token'] = $plainToken;
        }

        return $payload;
    }

    public function resetPassword(string $email, string $token, string $newPassword): void
    {
        $normalizedEmail = strtolower(trim($email));
        $incomingHash = hash('sha256', $token);
        $record = DB::table('password_reset_tokens')
            ->whereRaw('LOWER(email) = ?', [$normalizedEmail])
            ->first();

        if (! $record) {
            hash_equals(hash('sha256', 'invalid-placeholder-token'), $incomingHash);
            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_PASSWORD_RESET_FAILED,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: [
                    'email_hint' => SensitiveDataSanitizerProcessor::maskIdentifier($normalizedEmail),
                    'reason' => 'token_not_found',
                ],
            );

            throw ValidationException::withMessages([
                'token' => ['Token de recuperação inválido ou expirado.'],
            ]);
        }

        $createdAt = Carbon::parse($record->created_at);
        if ($createdAt->copy()->addMinutes($this->passwordResetTtlMinutes())->isPast()) {
            DB::table('password_reset_tokens')->where('email', $record->email)->delete();
            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_PASSWORD_RESET_FAILED,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: [
                    'email_hint' => SensitiveDataSanitizerProcessor::maskIdentifier($normalizedEmail),
                    'reason' => 'token_expired',
                ],
            );

            throw ValidationException::withMessages([
                'token' => ['Token de recuperação expirado. Solicite um novo link.'],
            ]);
        }

        if (! hash_equals((string) $record->token, $incomingHash)) {
            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_PASSWORD_RESET_FAILED,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: [
                    'email_hint' => SensitiveDataSanitizerProcessor::maskIdentifier($normalizedEmail),
                    'reason' => 'token_mismatch',
                ],
            );

            throw ValidationException::withMessages([
                'token' => ['Token de recuperação inválido ou expirado.'],
            ]);
        }

        $user = User::whereRaw('LOWER(email) = ?', [$normalizedEmail])->first();
        if (! $user || ! $user->isActive()) {
            DB::table('password_reset_tokens')->where('email', $record->email)->delete();
            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_PASSWORD_RESET_FAILED,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: [
                    'email_hint' => SensitiveDataSanitizerProcessor::maskIdentifier($normalizedEmail),
                    'reason' => 'inactive_or_missing_user',
                ],
            );

            throw ValidationException::withMessages([
                'token' => ['Token de recuperação inválido ou expirado.'],
            ]);
        }

        DB::transaction(function () use ($record, $user, $newPassword): void {
            // Single-use: consume token immediately before mutating credentials
            DB::table('password_reset_tokens')->where('email', $record->email)->delete();

            $user->update(['password' => $newPassword]);
            $user->tokens()->delete();
            CacheKeys::forgetAuthUser($user->id);
            Patient::where('user_id', $user->id)->update(['portal_password_encrypted' => null]);
        });

        $this->securityAudit->record(
            eventType: SecurityAuditService::EVENT_PASSWORD_RESET_COMPLETED,
            severity: SecurityAuditLog::SEVERITY_INFO,
            metadata: ['revoked_all_tokens' => true],
            actor: $user,
        );
    }

    private function passwordResetTtlMinutes(): int
    {
        $configured = (int) config('auth.passwords.users.expire', self::PASSWORD_RESET_TTL_MINUTES);

        return max(1, min(60, $configured));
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
