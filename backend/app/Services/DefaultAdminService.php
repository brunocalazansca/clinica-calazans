<?php

namespace App\Services;

use App\Models\User;
use App\Support\CacheKeys;
use Database\Seeders\RoleSeeder;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Spatie\Permission\Models\Role;
use Spatie\Permission\PermissionRegistrar;

class DefaultAdminService
{
    private const CHECK_CACHE_KEY = 'system:default_admin_ensured';

    private const CHECK_TTL_SECONDS = 600; // 10 minutes

    /**
     * Guarantees the 4 base RBAC roles and the default clinic administrator
     * (`bcalazanscarritilha@gmail.com`) exist in the database with the `admin` role.
     *
     * @param  array{name?: string|null, google_id?: string|null, password?: string|null, cpf?: string|null, phone?: string|null}  $attributes
     */
    public function ensure(array $attributes = []): User
    {
        $admin = DB::transaction(function () use ($attributes): User {
            foreach (RoleSeeder::ROLES as $roleName) {
                Role::firstOrCreate([
                    'name' => $roleName,
                    'guard_name' => 'web',
                ]);
            }

            /** @var User|null $user */
            $user = User::with('roles')
                ->whereRaw('LOWER(email) = ?', [User::DEFAULT_ADMIN_EMAIL])
                ->first();

            if (! $user) {
                $name = isset($attributes['name']) && trim((string) $attributes['name']) !== ''
                    ? trim((string) $attributes['name'])
                    : User::DEFAULT_ADMIN_NAME;

                $username = User::where('username', User::DEFAULT_ADMIN_USERNAME)->exists()
                    ? null
                    : User::DEFAULT_ADMIN_USERNAME;

                $user = User::create([
                    'name' => $name,
                    'username' => $username,
                    'email' => User::DEFAULT_ADMIN_EMAIL,
                    'google_id' => $attributes['google_id'] ?? null,
                    'cpf' => $attributes['cpf'] ?? null,
                    'phone' => $attributes['phone'] ?? null,
                    'password' => $attributes['password'] ?? null,
                    'email_verified_at' => now(),
                    'active' => true,
                    'onboarding_completed_at' => now(),
                ]);
            } else {
                $updates = [];

                if (! $user->isActive()) {
                    $updates['active'] = true;
                }
                if ($user->onboarding_completed_at === null) {
                    $updates['onboarding_completed_at'] = now();
                }
                if ($user->email_verified_at === null) {
                    $updates['email_verified_at'] = now();
                }
                if (! empty($attributes['google_id']) && empty($user->google_id)) {
                    $updates['google_id'] = $attributes['google_id'];
                }
                if (! empty($attributes['name']) && $user->name === User::DEFAULT_ADMIN_NAME && trim((string) $attributes['name']) !== '') {
                    $updates['name'] = trim((string) $attributes['name']);
                }
                if (! empty($attributes['password']) && empty($user->password)) {
                    $updates['password'] = $attributes['password'];
                }

                if ($updates !== []) {
                    $user->update($updates);
                }
            }

            if (! $user->hasRole('admin')) {
                $user->syncRoles(['admin']);
            }

            return $user->refresh()->load(['roles.permissions', 'permissions']);
        });

        app(PermissionRegistrar::class)->forgetCachedPermissions();
        CacheKeys::forgetAuthUser($admin->id);
        Cache::put(self::CHECK_CACHE_KEY, true, self::CHECK_TTL_SECONDS);

        return $admin;
    }

    /**
     * Lightweight guard invoked on auth/health entrypoints:
     * hits local cache (0 DB queries when already ensured) and automatically
     * re-provisions the default admin if the database was wiped.
     */
    public function ensureIfMissing(): void
    {
        if (app()->runningUnitTests()) {
            return;
        }

        if (Cache::get(self::CHECK_CACHE_KEY) === true) {
            return;
        }

        $exists = User::whereRaw('LOWER(email) = ?', [User::DEFAULT_ADMIN_EMAIL])
            ->whereHas('roles', fn ($q) => $q->where('name', 'admin'))
            ->exists();

        if (! $exists) {
            $this->ensure();

            return;
        }

        Cache::put(self::CHECK_CACHE_KEY, true, self::CHECK_TTL_SECONDS);
    }
}
