<?php

namespace App\Repositories;

use App\Models\TimeEntry;
use App\Repositories\Contracts\TimeEntryRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * @extends EloquentBaseRepository<TimeEntry>
 */
class TimeEntryRepository extends EloquentBaseRepository implements TimeEntryRepositoryInterface
{
    public function __construct(TimeEntry $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with('employee:id,full_name,department,expected_lunch_out,expected_clock_out');

        if (! empty($filters['employee_id'])) {
            $query->where('employee_id', $filters['employee_id']);
        }

        if (! empty($filters['date'])) {
            $this->whereDateColumn($query, 'entry_date', '=', (string) $filters['date']);
        }

        if (! empty($filters['month'])) {
            $start = $filters['month'].'-01';
            $end = date('Y-m-t', strtotime($start));
            $this->whereDateBetween($query, 'entry_date', $start, $end);
        }

        return $query->orderByDesc('entry_date')->orderByDesc('created_at');
    }

    public function findForEmployeeOnDate(string $employeeId, string $date): ?TimeEntry
    {
        $query = $this->newQuery()->where('employee_id', $employeeId);
        $this->whereDateColumn($query, 'entry_date', '=', $date);

        return $query->first();
    }

    public function sumOvertimeMinutes(string $employeeId): int
    {
        return (int) $this->newQuery()
            ->where('employee_id', $employeeId)
            ->sum('overtime_minutes');
    }

    public function sumOvertimeMinutesByEmployee(?array $employeeIds = null): array
    {
        if ($employeeIds !== null && $employeeIds === []) {
            return [];
        }

        $query = $this->newQuery()
            ->selectRaw('employee_id, COALESCE(SUM(overtime_minutes), 0) as total_minutes');

        if ($employeeIds !== null) {
            $query->whereIn('employee_id', $employeeIds);
        }

        return $query->groupBy('employee_id')
            ->pluck('total_minutes', 'employee_id')
            ->map(fn ($v): int => (int) $v)
            ->all();
    }

    public function countOpenOnDate(string $date): int
    {
        $query = $this->newQuery()
            ->whereNotNull('clock_in')
            ->whereNull('clock_out');
        $this->whereDateColumn($query, 'entry_date', '=', $date);

        return $query->count();
    }
}
