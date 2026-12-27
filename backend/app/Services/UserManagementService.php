<?php

namespace App\Services;

use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Models\Role;

class UserManagementService
{
    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, User>
     */
    public function list(array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        $query = User::query()->with('roles');

        if (! empty($filters['q'])) {
            $term = '%'.strtolower((string) $filters['q']).'%';
            $query->where(function (Builder $q) use ($term): void {
                $q->whereRaw('LOWER(name) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(email) LIKE ?', [$term]);
            });
        }

        if (! empty($filters['role'])) {
            $role = (string) $filters['role'];
            $query->whereHas('roles', fn (Builder $r) => $r->where('name', $role));
        }

        return $query->orderBy('name')->paginate(max(1, min(100, $perPage)));
    }

    /**
     * Assigns a single primary role to a user, enforcing the Last Administrator rule:
     * the sole `admin` in the system cannot have their role changed until at least
     * 2 users hold the `admin` role.
     */
    public function assignRole(int $userId, string $role): User
    {
        return DB::transaction(function () use ($userId, $role): User {
            /** @var User $user */
            $user = User::with('roles')->findOrFail($userId);

            if ($user->hasRole('admin') && $role !== 'admin') {
                $adminCount = User::role('admin')->count();

                if ($adminCount < 2) {
                    throw ValidationException::withMessages([
                        'role' => [
                            'Não é possível alterar o perfil do único Administrador do sistema. Cadastre ou promova outro Administrador antes de fazer esta alteração.',
                        ],
                    ]);
                }
            }

            Role::firstOrCreate(['name' => $role, 'guard_name' => 'web']);
            $user->syncRoles([$role]);

            return $user->refresh()->load(['roles.permissions', 'permissions']);
        });
    }
}
