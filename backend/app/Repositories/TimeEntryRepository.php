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
        $query->with('employee');

        if (! empty($filters['employee_id'])) {
            $query->where('employee_id', $filters['employee_id']);
        }

        if (! empty($filters['date'])) {
            $query->whereDate('entry_date', $filters['date']);
        }

        if (! empty($filters['month'])) {
            $start = $filters['month'].'-01';
            $end = date('Y-m-t', strtotime($start));
            $query->whereDate('entry_date', '>=', $start)
                ->whereDate('entry_date', '<=', $end);
        }

        return $query->orderByDesc('entry_date')->orderByDesc('created_at');
    }

    public function findForEmployeeOnDate(string $employeeId, string $date): ?TimeEntry
    {
        return $this->newQuery()
            ->where('employee_id', $employeeId)
            ->whereDate('entry_date', $date)
            ->first();
    }

    public function sumOvertimeMinutes(string $employeeId): int
    {
        return (int) $this->newQuery()
            ->where('employee_id', $employeeId)
            ->sum('overtime_minutes');
    }

    public function countOpenOnDate(string $date): int
    {
        return $this->newQuery()
            ->whereDate('entry_date', $date)
            ->whereNotNull('clock_in')
            ->whereNull('clock_out')
            ->count();
    }
}
