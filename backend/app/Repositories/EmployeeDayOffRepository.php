<?php

namespace App\Repositories;

use App\Models\EmployeeDayOff;
use App\Repositories\Contracts\EmployeeDayOffRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * @extends EloquentBaseRepository<EmployeeDayOff>
 */
class EmployeeDayOffRepository extends EloquentBaseRepository implements EmployeeDayOffRepositoryInterface
{
    public function __construct(EmployeeDayOff $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with(['employee', 'approver']);

        if (! empty($filters['employee_id'])) {
            $query->where('employee_id', $filters['employee_id']);
        }

        if (! empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (! empty($filters['date'])) {
            $query->whereDate('off_date', $filters['date']);
        }

        if (! empty($filters['month'])) {
            $start = $filters['month'].'-01';
            $end = date('Y-m-t', strtotime($start));
            $query->whereDate('off_date', '>=', $start)
                ->whereDate('off_date', '<=', $end);
        }

        return $query->orderByDesc('off_date');
    }

    public function existsForEmployeeOnDate(string $employeeId, string $date, ?string $ignoreId = null): bool
    {
        $query = $this->newQuery()
            ->where('employee_id', $employeeId)
            ->whereDate('off_date', $date);

        if ($ignoreId !== null) {
            $query->where('id', '!=', $ignoreId);
        }

        return $query->exists();
    }

    public function countApprovedReceptionistsOffOnDate(
        string $date,
        ?string $excludeEmployeeId = null,
        ?string $ignoreDayOffId = null,
    ): int {
        $query = $this->newQuery()
            ->whereDate('off_date', $date)
            ->where('status', 'Aprovado')
            ->whereHas('employee', fn (Builder $q) => $q->where('active', true)->where('department', 'Recepção'));

        if ($excludeEmployeeId !== null) {
            $query->where('employee_id', '!=', $excludeEmployeeId);
        }

        if ($ignoreDayOffId !== null) {
            $query->where('id', '!=', $ignoreDayOffId);
        }

        return $query->distinct('employee_id')->count('employee_id');
    }

    public function sumApprovedHoursDeducted(string $employeeId, ?string $ignoreDayOffId = null): int
    {
        $query = $this->newQuery()
            ->where('employee_id', $employeeId)
            ->where('status', 'Aprovado');

        if ($ignoreDayOffId !== null) {
            $query->where('id', '!=', $ignoreDayOffId);
        }

        return (int) $query->sum('hours_deducted');
    }
}
