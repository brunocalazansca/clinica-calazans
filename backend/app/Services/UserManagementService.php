<?php

namespace App\Services;

use App\Models\User;
use App\Support\CacheKeys;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Models\Role;

class UserManagementService
{
    public function __construct(
        private readonly UserOnboardingService $onboarding,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, User>
     */
    public function list(array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        $query = User::query()->with(['roles', 'employee', 'doctor', 'patient']);

        if (! empty($filters['q'])) {
            $term = '%'.strtolower((string) $filters['q']).'%';
            $query->where(function (Builder $q) use ($term): void {
                $q->whereRaw('LOWER(name) LIKE ?', [$term])
                    ->orWhereRaw("LOWER(COALESCE(email, '')) LIKE ?", [$term])
                    ->orWhereRaw("LOWER(COALESCE(username, '')) LIKE ?", [$term]);
            });
        }

        if (! empty($filters['role'])) {
            $role = (string) $filters['role'];
            $query->whereHas('roles', fn (Builder $r) => $r->where('name', $role));
        }

        if (isset($filters['status']) && $filters['status'] !== '') {
            $status = (string) $filters['status'];
            if ($status === 'Desativado') {
                $query->where('active', false);
            } elseif ($status === 'Pendente de ativação') {
                $query->where('active', true)->whereNull('onboarding_completed_at')
                    ->whereHas('roles', fn (Builder $r) => $r->whereIn('name', ['recepcao', 'medico']));
            } elseif ($status === 'Ativo') {
                $query->where('active', true);
            }
        }

        return $query->orderBy('name')->paginate(max(1, min(100, $perPage)));
    }

    /**
     * Assigns a single primary role to a user, enforcing the Last Active Administrator rule:
     * the sole active `admin` in the system cannot have their role changed until at least
     * 2 active users hold the `admin` role.
     */
    public function assignRole(int $userId, string $role): User
    {
        return DB::transaction(function () use ($userId, $role): User {
            /** @var User $user */
            $user = User::with('roles')->findOrFail($userId);

            if ($user->hasRole('admin') && $user->isActive() && $role !== 'admin') {
                $activeAdminCount = User::role('admin')->where('active', true)->count();

                if ($activeAdminCount < 2) {
                    throw ValidationException::withMessages([
                        'role' => [
                            'Não é possível alterar o perfil do único Administrador ativo do sistema. Cadastre ou promova outro Administrador antes de fazer esta alteração.',
                        ],
                    ]);
                }
            }

            Role::firstOrCreate(['name' => $role, 'guard_name' => 'web']);
            $user->syncRoles([$role]);
            CacheKeys::forgetAuthUser($user->id);

            return $user->refresh()->load(['roles.permissions', 'permissions']);
        });
    }

    /**
     * Activates or deactivates a user account.
     * Deactivating revokes all active Sanctum tokens immediately and blocks new logins.
     * Prevents deactivating the last active `admin`.
     */
    public function updateStatus(int $userId, bool $active): User
    {
        return DB::transaction(function () use ($userId, $active): User {
            /** @var User $user */
            $user = User::with('roles')->findOrFail($userId);

            if (! $active && $user->hasRole('admin') && $user->isActive()) {
                $activeAdminCount = User::role('admin')->where('active', true)->count();

                if ($activeAdminCount < 2) {
                    throw ValidationException::withMessages([
                        'active' => [
                            'Não é possível desativar o único Administrador ativo do sistema. Promova outro Administrador antes de desativar esta conta.',
                        ],
                    ]);
                }
            }

            $user->update(['active' => $active]);

            if (! $active) {
                $user->tokens()->delete();
            }

            CacheKeys::forgetAuthUser($user->id);

            return $user->refresh()->load(['roles.permissions', 'permissions']);
        });
    }

    /**
     * Issues a new 48h activation link for a pre-registered / pending user.
     *
     * @return array{user_id: int, email: string, activation_url: string, expires_at: string}
     */
    public function resendActivation(int $userId): array
    {
        /** @var User $user */
        $user = User::with('roles')->findOrFail($userId);
        $invite = $this->onboarding->issueActivationLink($user);

        return [
            'user_id' => $user->id,
            'email' => $user->email,
            'activation_url' => $invite['activation_url'],
            'expires_at' => $invite['expires_at'],
        ];
    }
}
