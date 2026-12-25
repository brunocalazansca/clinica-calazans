<?php

namespace App\Services;

use App\Models\User;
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
        $user = User::create([
            'name' => $data['name'],
            'email' => $data['email'],
            'password' => $data['password'],
            'cpf' => $data['cpf'] ?? null,
            'phone' => $data['phone'] ?? null,
        ]);

        // Public signups always receive only the 'paciente' role to prevent privilege escalation.
        Role::firstOrCreate(['name' => 'paciente', 'guard_name' => 'web']);
        $user->assignRole('paciente');

        $token = $user->createToken('spa-auth')->plainTextToken;

        return [
            'user' => $user->load('roles'),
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
            'user' => $user->load('roles'),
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
        } elseif (! $user->google_id) {
            $user->update(['google_id' => $socialUser->getId()]);
        }

        $token = $user->createToken('google-oauth')->plainTextToken;

        return [
            'user' => $user->load('roles'),
            'token' => $token,
        ];
    }

    public function logout(User $user): void
    {
        $user->currentAccessToken()?->delete();
    }
}
