<?php

namespace App\Services;

use App\Models\Patient;
use App\Models\User;
use App\Support\CacheKeys;
use App\Support\DomainCache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Spatie\Permission\Models\Role;

class PatientCredentialService
{
    /**
     * Unambiguous uppercase alphanumeric alphabet (omits 0, O, 1, I, l and symbols)
     * so printed passwords are easy to read on paper.
     */
    public const READABLE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

    public const DEFAULT_PASSWORD_LENGTH = 8;

    public function __construct(
        private readonly DomainCache $cache,
    ) {}

    /**
     * Generates a unique `primeiro.ultimo` ASCII lowercase username for a patient.
     * Examples:
     *   - "João Pedro de Araújo" => "joao.araujo"
     *   - "Maria" => "maria"
     *   - Collisions => "maria.silva2", "maria.silva3", ...
     */
    public function generateUsername(string $fullName): string
    {
        $ascii = strtolower(Str::ascii(trim($fullName)));
        $rawParts = preg_split('/\s+/', $ascii) ?: [];

        $tokens = [];
        foreach ($rawParts as $part) {
            $clean = preg_replace('/[^a-z0-9]/', '', $part) ?? '';
            if ($clean !== '') {
                $tokens[] = $clean;
            }
        }

        if ($tokens === []) {
            $base = 'paciente';
        } elseif (count($tokens) === 1) {
            $base = $tokens[0];
        } else {
            $base = $tokens[0].'.'.$tokens[count($tokens) - 1];
        }

        // Reserve room for numeric collision suffix within varchar(80).
        $base = substr($base, 0, 70);

        $candidate = $base;
        $suffix = 2;

        while (User::where('username', $candidate)->exists()) {
            $candidate = $base.$suffix;
            $suffix++;
        }

        return $candidate;
    }

    /**
     * Generates a cryptographically random readable password of the given length
     * using only unambiguous characters (A-Z except I/O, and digits 2-9).
     */
    public function generateReadablePassword(int $length = self::DEFAULT_PASSWORD_LENGTH): string
    {
        $alphabet = self::READABLE_ALPHABET;
        $maxIndex = strlen($alphabet) - 1;
        $password = '';

        for ($i = 0; $i < $length; $i++) {
            $password .= $alphabet[random_int(0, $maxIndex)];
        }

        return $password;
    }

    /**
     * Creates a linked `paciente` User account for a newly created (or legacy) Patient
     * and returns the freshly generated plaintext credentials ONCE for immediate display/printing.
     *
     * @return array{user: User, username: string, password: string}
     */
    public function provisionForPatient(Patient $patient): array
    {
        return DB::transaction(function () use ($patient): array {
            $username = $this->generateUsername($patient->full_name);
            $plainPassword = $this->generateReadablePassword();

            $userEmail = null;
            if (! empty($patient->email)) {
                $normalizedEmail = strtolower(trim((string) $patient->email));
                $emailTaken = User::whereRaw('LOWER(email) = ?', [$normalizedEmail])->exists();
                if (! $emailTaken) {
                    $userEmail = $normalizedEmail;
                }
            }

            $user = User::create([
                'name' => $patient->full_name,
                'username' => $username,
                'email' => $userEmail,
                'cpf' => $patient->cpf ?: null,
                'phone' => $patient->phone ?: null,
                'birth_date' => $patient->birth_date?->toDateString(),
                'password' => Hash::make($plainPassword),
                'active' => true,
                'onboarding_completed_at' => now(),
            ]);

            Role::firstOrCreate(['name' => 'paciente', 'guard_name' => 'web']);
            $user->assignRole('paciente');

            $patient->update([
                'user_id' => $user->id,
                'portal_password_encrypted' => Crypt::encryptString($plainPassword),
            ]);

            return [
                'user' => $user,
                'username' => $username,
                'password' => $plainPassword,
            ];
        });
    }

    /**
     * Resets the portal password for an existing patient (or creates their portal User if legacy).
     * Revokes existing Sanctum tokens and returns `{ username, password }` once for printing.
     *
     * @return array{username: string, password: string}
     */
    public function resetPortalPassword(Patient $patient): array
    {
        $result = DB::transaction(function () use ($patient): array {
            $patient->load('user');

            if (! $patient->user) {
                $provisioned = $this->provisionForPatient($patient);

                return [
                    'username' => $provisioned['username'],
                    'password' => $provisioned['password'],
                ];
            }

            /** @var User $user */
            $user = $patient->user;
            $username = $user->username ?: $this->generateUsername($patient->full_name);
            $plainPassword = $this->generateReadablePassword();

            $user->update([
                'username' => $username,
                'cpf' => $user->cpf ?: $patient->cpf,
                'phone' => $user->phone ?: $patient->phone,
                'password' => Hash::make($plainPassword),
                'onboarding_completed_at' => $user->onboarding_completed_at ?? now(),
            ]);

            if ($user->getRoleNames()->isEmpty()) {
                Role::firstOrCreate(['name' => 'paciente', 'guard_name' => 'web']);
                $user->assignRole('paciente');
            }

            if (! $user->hasAnyRole(['admin', 'recepcao', 'medico'])) {
                $patient->update([
                    'portal_password_encrypted' => Crypt::encryptString($plainPassword),
                ]);
            }

            $user->tokens()->delete();

            return [
                'username' => $username,
                'password' => $plainPassword,
            ];
        });

        $this->cache->bump(DomainCache::DOMAIN_PATIENTS);
        if ($patient->user_id !== null) {
            CacheKeys::forgetAuthUser($patient->user_id);
        }

        return $result;
    }

    /**
     * Ensures a patient has portal credentials (username + readable 8-char password)
     * ready for exam protocol printing and direct login — even if the patient originally
     * signed in via Google OAuth or was created before automatic credential provisioning.
     * Preserves `google_id` and never overwrites passwords of staff/doctor accounts.
     *
     * @return array{username: string|null, password: string|null}
     */
    public function ensureExamProtocolCredentials(Patient $patient): array
    {
        $changed = false;

        $result = DB::transaction(function () use ($patient, &$changed): array {
            $patient->load('user.roles');

            if (! $patient->user) {
                $provisioned = $this->provisionForPatient($patient);
                $changed = true;

                return [
                    'username' => $provisioned['username'],
                    'password' => $provisioned['password'],
                ];
            }

            /** @var User $user */
            $user = $patient->user;
            $username = $user->username;
            $userUpdates = [];

            if (empty($username)) {
                $username = $this->generateUsername($patient->full_name);
                $userUpdates['username'] = $username;
            }

            $isPurePatient = ! $user->hasAnyRole(['admin', 'recepcao', 'medico']);
            $portalPassword = $isPurePatient ? $patient->decryptedPortalPassword() : null;

            if ($isPurePatient && $portalPassword === null) {
                $portalPassword = $this->generateReadablePassword();
                $userUpdates['password'] = Hash::make($portalPassword);
                $patient->update([
                    'portal_password_encrypted' => Crypt::encryptString($portalPassword),
                ]);
                $changed = true;
            }

            if ($userUpdates !== []) {
                $user->update($userUpdates);
                $changed = true;
            }

            return [
                'username' => $username,
                'password' => $portalPassword,
            ];
        });

        if ($changed) {
            $this->cache->bump(DomainCache::DOMAIN_PATIENTS);
        }

        return $result;
    }
}
