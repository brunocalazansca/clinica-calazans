<?php

namespace App\Repositories;

use App\Models\SalaryAdvance;
use App\Repositories\Contracts\SalaryAdvanceRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

/**
 * @extends EloquentBaseRepository<SalaryAdvance>
 */
class SalaryAdvanceRepository extends EloquentBaseRepository implements SalaryAdvanceRepositoryInterface
{
    public function __construct(SalaryAdvance $model)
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

        if (! empty($filters['month'])) {
            $start = $filters['month'].'-01';
            $end = date('Y-m-t', strtotime($start));
            $query->whereDate('request_date', '>=', $start)
                ->whereDate('request_date', '<=', $end);
        }

        return $query->orderByDesc('request_date')->orderByDesc('created_at');
    }

    public function getForMonth(string $month, ?string $employeeId = null): Collection
    {
        $start = $month.'-01';
        $end = date('Y-m-t', strtotime($start));

        $query = $this->newQuery()
            ->with('employee')
            ->whereDate('request_date', '>=', $start)
            ->whereDate('request_date', '<=', $end);

        if ($employeeId !== null) {
            $query->where('employee_id', $employeeId);
        }

        return $query->get();
    }
}
