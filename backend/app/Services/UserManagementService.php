<?php

namespace App\Services;

use App\Models\MedicationMovement;
use App\Models\SecurityAuditLog;
use App\Models\User;
use App\Support\CacheKeys;
use App\Support\DomainCache;
use App\Support\SqlSanitizer;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Models\Role;

class UserManagementService
{
    public function __construct(
        private readonly DomainCache $cache,
        private readonly SecurityAuditService $securityAudit,
    ) {}

    /**
     * Lists internal system users (excludes `paciente` accounts from Gestão de Usuários).
     *
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, User>
     */
    public function list(array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        $query = User::query()
            ->with(['roles', 'employee', 'doctor', 'patient'])
            ->whereDoesntHave('roles', fn (Builder $r) => $r->where('name', 'paciente'))
            ->where(function (Builder $q): void {
                $q->whereHas('roles', fn (Builder $r) => $r->whereIn('name', ['admin', 'recepcao', 'medico']))
                    ->orWhereDoesntHave('patient');
            });

        if (! empty($filters['q'])) {
            $term = SqlSanitizer::likePattern((string) $filters['q']);
            $query->where(function (Builder $q) use ($term): void {
                $q->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereRaw("LOWER(COALESCE(email, '')) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereRaw("LOWER(COALESCE(username, '')) LIKE ? ESCAPE '!'", [$term]);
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
            } elseif ($status === 'Ativo') {
                $query->where('active', true);
            }
        }

        return $query->orderBy('name')->paginate(SqlSanitizer::clampPerPage($perPage));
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

            $previousRoles = $user->getRoleNames()->values()->all();
            Role::firstOrCreate(['name' => $role, 'guard_name' => 'web']);
            $user->syncRoles([$role]);
            CacheKeys::forgetAuthUser($user->id);

            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_USER_ROLE_CHANGED,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: [
                    'target_user_id' => $user->id,
                    'previous_roles' => $previousRoles,
                    'new_role' => $role,
                ],
            );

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

            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_USER_STATUS_CHANGED,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: [
                    'target_user_id' => $user->id,
                    'active' => $active,
                ],
            );

            return $user->refresh()->load(['roles.permissions', 'permissions']);
        });
    }

    /**
     * Permanently deletes a user account while preserving clinical and financial history
     * (all user FKs use `nullOnDelete()`). Enforces self-deletion, primary admin, and
     * last active administrator protections.
     */
    public function delete(int $userId, User $actor): bool
    {
        return DB::transaction(function () use ($userId, $actor): bool {
            /** @var User $user */
            $user = User::with(['roles', 'patient'])->findOrFail($userId);

            if ($user->id === $actor->id) {
                throw ValidationException::withMessages([
                    'user' => ['Você não pode excluir a sua própria conta de usuário.'],
                ]);
            }

            if (User::isDefaultAdminEmail($user->email)) {
                throw ValidationException::withMessages([
                    'user' => ['Não é possível excluir a conta do administrador principal do sistema.'],
                ]);
            }

            if ($user->hasRole('admin') && $user->isActive()) {
                $activeAdminCount = User::role('admin')->where('active', true)->count();

                if ($activeAdminCount < 2) {
                    throw ValidationException::withMessages([
                        'user' => [
                            'Não é possível excluir o único Administrador ativo do sistema. Promova outro Administrador antes de excluir esta conta.',
                        ],
                    ]);
                }
            }

            if ($user->patient) {
                $patient = $user->patient;
                $hasHistory = $patient->appointments()->exists()
                    || $patient->examResults()->exists()
                    || $patient->financialTransactions()->exists()
                    || $patient->queueEntries()->exists()
                    || $patient->clinicalVisits()->exists()
                    || $patient->clinicalDocuments()->exists()
                    || MedicationMovement::where('patient_id', $patient->id)->exists();

                if (! $hasHistory) {
                    $patient->delete();
                }
            }

            $deletedRoles = $user->getRoleNames()->values()->all();
            $user->tokens()->delete();
            $user->syncRoles([]);
            $user->syncPermissions([]);

            $deleted = (bool) $user->delete();

            CacheKeys::forgetAuthUser($userId);
            $this->cache->bumpMany([
                DomainCache::DOMAIN_DOCTORS,
                DomainCache::DOMAIN_EMPLOYEES,
                DomainCache::DOMAIN_PATIENTS,
            ]);
            CacheKeys::forgetDoctors();

            if ($deleted) {
                $this->securityAudit->record(
                    eventType: SecurityAuditService::EVENT_USER_DELETED,
                    severity: SecurityAuditLog::SEVERITY_CRITICAL,
                    metadata: [
                        'target_user_id' => $userId,
                        'target_roles' => $deletedRoles,
                    ],
                    actor: $actor,
                );
            }

            return $deleted;
        });
    }
}
