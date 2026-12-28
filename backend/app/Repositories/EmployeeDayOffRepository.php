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
        $query->with(['employee:id,full_name,department,active', 'approver:id,name']);

        if (! empty($filters['employee_id'])) {
            $query->where('employee_id', $filters['employee_id']);
        }

        if (! empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (! empty($filters['date'])) {
            $this->whereDateColumn($query, 'off_date', '=', (string) $filters['date']);
        }

        if (! empty($filters['month'])) {
            $start = $filters['month'].'-01';
            $end = date('Y-m-t', strtotime($start));
            $this->whereDateBetween($query, 'off_date', $start, $end);
        }

        return $query->orderByDesc('off_date');
    }

    public function existsForEmployeeOnDate(string $employeeId, string $date, ?string $ignoreId = null): bool
    {
        $query = $this->newQuery()
            ->where('employee_id', $employeeId);
        $this->whereDateColumn($query, 'off_date', '=', $date);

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
            ->where('status', 'Aprovado')
            ->whereHas('employee', fn (Builder $q) => $q->where('active', true)->where('department', 'Recepção'));
        $this->whereDateColumn($query, 'off_date', '=', $date);

        if ($excludeEmployeeId !== null) {
            $query->where('employee_id', '!=', $excludeEmployeeId);
        }

        if ($ignoreDayOffId !== null) {
            $query->where('id', '!=', $ignoreDayOffId);
        }

        return $query->distinct('employee_id')->count('employee_id');
    }

    public function countApprovedReceptionistsOffByDateRange(string $startDate, string $endDate): array
    {
        $query = $this->newQuery()
            ->selectRaw('off_date, COUNT(DISTINCT employee_id) as total')
            ->where('status', 'Aprovado')
            ->whereHas('employee', fn (Builder $q) => $q->where('active', true)->where('department', 'Recepção'));

        $this->whereDateBetween($query, 'off_date', $startDate, $endDate);

        $rows = $query->groupBy('off_date')->get();

        $counts = [];
        foreach ($rows as $row) {
            $rawDate = (string) $row->getRawOriginal('off_date');
            $day = substr($rawDate, 0, 10);
            $counts[$day] = ($counts[$day] ?? 0) + (int) $row->getAttribute('total');
        }

        return $counts;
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

    public function sumApprovedHoursDeductedByEmployee(?array $employeeIds = null): array
    {
        if ($employeeIds !== null && $employeeIds === []) {
            return [];
        }

        $query = $this->newQuery()
            ->selectRaw('employee_id, COALESCE(SUM(hours_deducted), 0) as total_hours')
            ->where('status', 'Aprovado');

        if ($employeeIds !== null) {
            $query->whereIn('employee_id', $employeeIds);
        }

        return $query->groupBy('employee_id')
            ->pluck('total_hours', 'employee_id')
            ->map(fn ($v): int => (int) $v)
            ->all();
    }
}
