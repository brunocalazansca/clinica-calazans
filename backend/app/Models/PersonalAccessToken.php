<?php

namespace App\Models;

use App\Support\CacheKeys;
use Illuminate\Database\Eloquent\Collection as EloquentCollection;
use Illuminate\Support\Facades\Cache;
use Laravel\Sanctum\PersonalAccessToken as SanctumPersonalAccessToken;
use Spatie\Permission\Models\Role;

/**
 * High-performance Sanctum PersonalAccessToken model:
 * - Caches Bearer token + User + Spatie Roles as plain arrays (compatible with `serializable_classes => false`),
 *   eliminating 3 remote Postgres SELECT queries per authenticated API request.
 * - Throttles `last_used_at` updates to once every 10 minutes, eliminating a remote Postgres UPDATE on every GET.
 * - Immediately invalidated via per-user version bump (`CacheKeys::forgetAuthUser`) on logout, role change,
 *   deactivation, password reset, PIN update, or onboarding completion.
 */
class PersonalAccessToken extends SanctumPersonalAccessToken
{
    /**
     * @param  string  $token
     * @return static|null
     */
    public static function findToken($token)
    {
        if (app()->runningUnitTests()) {
            return parent::findToken($token);
        }

        $lookupHash = hash('sha256', $token);
        $cacheKey = CacheKeys::sanctumToken($lookupHash);

        /** @var array{token: array<string, mixed>, user: array<string, mixed>, roles: list<array<string, mixed>>, user_version: int}|null $cached */
        $cached = Cache::get($cacheKey);

        if (is_array($cached) && isset($cached['token'], $cached['user']['id'], $cached['user_version'])) {
            if ((int) $cached['user_version'] === CacheKeys::authUserVersion($cached['user']['id'])) {
                return self::hydrateFromCache($cached);
            }

            Cache::forget($cacheKey);
        }

        /** @var static|null $instance */
        $instance = parent::findToken($token);
        if (! $instance) {
            return null;
        }

        $instance->load(['tokenable.roles']);
        $tokenable = $instance->tokenable;

        if ($tokenable instanceof User) {
            $roles = $tokenable->roles
                ->map(static fn (Role $role): array => $role->getAttributes())
                ->values()
                ->all();

            Cache::put($cacheKey, [
                'token' => $instance->getAttributes(),
                'user' => $tokenable->getAttributes(),
                'roles' => $roles,
                'user_version' => CacheKeys::authUserVersion($tokenable->id),
            ], CacheKeys::TTL_AUTH_USER);
        }

        return $instance;
    }

    /**
     * Throttles Sanctum's `last_used_at` write so read requests do not trigger a remote SQL UPDATE on every call.
     *
     * @param  array<string, mixed>  $options
     */
    public function save(array $options = []): bool
    {
        if (! app()->runningUnitTests() && $this->exists) {
            $dirty = array_keys($this->getDirty());
            $onlyLastUsed = $dirty !== [] && array_diff($dirty, ['last_used_at', 'updated_at']) === [];

            if ($onlyLastUsed) {
                $throttleKey = CacheKeys::sanctumLastUsed($this->getKey());
                if (! Cache::add($throttleKey, true, CacheKeys::TTL_SANCTUM_LAST_USED)) {
                    $this->syncChanges();

                    return true;
                }
            }
        }

        return parent::save($options);
    }

    public function delete(): ?bool
    {
        if ($this->tokenable_id !== null) {
            CacheKeys::forgetAuthUser($this->tokenable_id);
        }

        if ($this->getKey() !== null) {
            Cache::forget(CacheKeys::sanctumLastUsed($this->getKey()));
        }

        return parent::delete();
    }

    /**
     * @param  array{token: array<string, mixed>, user: array<string, mixed>, roles: list<array<string, mixed>>, user_version: int}  $payload
     * @return static
     */
    private static function hydrateFromCache(array $payload): static
    {
        /** @var static $token */
        $token = (new static)->newFromBuilder($payload['token']);

        /** @var User $user */
        $user = (new User)->newFromBuilder($payload['user']);

        $roleModels = new EloquentCollection(
            array_map(
                static fn (array $attrs): Role => (new Role)->newFromBuilder($attrs),
                $payload['roles'] ?? [],
            ),
        );

        $user->setRelation('roles', $roleModels);
        $token->setRelation('tokenable', $user);

        return $token;
    }
}
