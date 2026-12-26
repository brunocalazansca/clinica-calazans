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
            $this->whereDateBetween($query, 'request_date', $start, $end);
        }

        return $query->orderByDesc('request_date')->orderByDesc('created_at');
    }

    public function getForMonth(string $month, ?string $employeeId = null): Collection
    {
        $start = $month.'-01';
        $end = date('Y-m-t', strtotime($start));

        $query = $this->newQuery()->with('employee');
        $this->whereDateBetween($query, 'request_date', $start, $end);

        if ($employeeId !== null) {
            $query->where('employee_id', $employeeId);
        }

        return $query->get();
    }

    public function summarizeForMonth(string $month): array
    {
        $start = $month.'-01';
        $end = date('Y-m-t', strtotime($start));

        $query = $this->newQuery()
            ->selectRaw('status, COUNT(*) as total_count, COALESCE(SUM(amount), 0) as total_amount');
        $this->whereDateBetween($query, 'request_date', $start, $end);

        $rows = $query->groupBy('status')->get();

        $totalAll = 0.0;
        $totalPending = 0.0;
        $pendingCount = 0;
        $totalApproved = 0.0;
        $totalDeducted = 0.0;

        foreach ($rows as $row) {
            $amount = round((float) $row->getAttribute('total_amount'), 2);
            $count = (int) $row->getAttribute('total_count');
            $status = (string) $row->getAttribute('status');

            $totalAll = round($totalAll + $amount, 2);

            if ($status === 'Pendente') {
                $totalPending = $amount;
                $pendingCount = $count;
            } elseif ($status === 'Aprovado') {
                $totalApproved = $amount;
            } elseif ($status === 'Descontado na Folha') {
                $totalDeducted = $amount;
            }
        }

        return [
            'month' => $month,
            'total_all' => $totalAll,
            'total_pending' => $totalPending,
            'pending_count' => $pendingCount,
            'total_approved' => $totalApproved,
            'total_deducted' => $totalDeducted,
        ];
    }
}
