<?php

namespace App\Repositories;

use App\Models\Employee;
use App\Repositories\Contracts\EmployeeRepositoryInterface;
use App\Support\SqlSanitizer;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

/**
 * @extends EloquentBaseRepository<Employee>
 */
class EmployeeRepository extends EloquentBaseRepository implements EmployeeRepositoryInterface
{
    public function __construct(Employee $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with(['user:id,name,email,cpf,phone,active,onboarding_completed_at', 'user.roles:id,name']);

        if (! empty($filters['q'])) {
            $term = SqlSanitizer::likePattern((string) $filters['q']);
            $query->where(function (Builder $q) use ($term): void {
                $q->whereRaw("LOWER(full_name) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereRaw("LOWER(job_title) LIKE ? ESCAPE '!'", [$term]);
            });
        }

        if (isset($filters['active']) && $filters['active'] !== '') {
            $query->where('active', filter_var($filters['active'], FILTER_VALIDATE_BOOLEAN));
        }

        if (! empty($filters['department'])) {
            $query->where('department', $filters['department']);
        }

        if (! empty($filters['user_id'])) {
            $query->where('user_id', $filters['user_id']);
        }

        return $query->orderBy('full_name');
    }

    public function findByUserId(int $userId): ?Employee
    {
        return $this->newQuery()->where('user_id', $userId)->first();
    }

    public function findActiveByUserId(int $userId): ?Employee
    {
        return $this->newQuery()
            ->where('user_id', $userId)
            ->where('active', true)
            ->first();
    }

    public function getActiveReceptionists(): Collection
    {
        return $this->newQuery()
            ->where('active', true)
            ->where('department', 'Recepção')
            ->orderBy('full_name')
            ->get();
    }

    public function countActiveReceptionists(): int
    {
        return $this->newQuery()
            ->where('active', true)
            ->where('department', 'Recepção')
            ->count();
    }

    public function countActive(): int
    {
        return $this->newQuery()->where('active', true)->count();
    }

    public function countDashboardStats(): array
    {
        $query = $this->newQuery()->where('active', true);

        if ($query->getConnection()->getDriverName() === 'pgsql') {
            $row = $query
                ->selectRaw('COUNT(*) as active_employees')
                ->selectRaw("COUNT(*) FILTER (WHERE department = 'Recepção') as active_receptionists")
                ->first();
        } else {
            $row = $query
                ->selectRaw('COUNT(*) as active_employees')
                ->selectRaw("COALESCE(SUM(CASE WHEN department = 'Recepção' THEN 1 ELSE 0 END), 0) as active_receptionists")
                ->first();
        }

        return [
            'active_employees' => (int) ($row?->getAttribute('active_employees') ?? 0),
            'active_receptionists' => (int) ($row?->getAttribute('active_receptionists') ?? 0),
        ];
    }
}
