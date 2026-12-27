<?php

namespace App\Repositories;

use App\Models\Employee;
use App\Repositories\Contracts\EmployeeRepositoryInterface;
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
        $query->with('user.roles');

        if (! empty($filters['q'])) {
            $term = '%'.strtolower((string) $filters['q']).'%';
            $query->where(function (Builder $q) use ($term): void {
                $q->whereRaw('LOWER(full_name) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(job_title) LIKE ?', [$term]);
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
}
