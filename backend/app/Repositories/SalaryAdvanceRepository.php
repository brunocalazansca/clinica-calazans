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
        $query->with(['employee:id,full_name,base_salary', 'approver:id,name']);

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

        $query = $this->newQuery();
        $this->whereDateBetween($query, 'request_date', $start, $end);

        if ($query->getConnection()->getDriverName() === 'pgsql') {
            $row = $query
                ->selectRaw('COALESCE(SUM(amount), 0) as total_all')
                ->selectRaw("COALESCE(SUM(amount) FILTER (WHERE status = 'Pendente'), 0) as total_pending")
                ->selectRaw("COUNT(*) FILTER (WHERE status = 'Pendente') as pending_count")
                ->selectRaw("COALESCE(SUM(amount) FILTER (WHERE status = 'Aprovado'), 0) as total_approved")
                ->selectRaw("COALESCE(SUM(amount) FILTER (WHERE status = 'Descontado na Folha'), 0) as total_deducted")
                ->first();
        } else {
            $row = $query
                ->selectRaw('COALESCE(SUM(amount), 0) as total_all')
                ->selectRaw("COALESCE(SUM(CASE WHEN status = 'Pendente' THEN amount ELSE 0 END), 0) as total_pending")
                ->selectRaw("COALESCE(SUM(CASE WHEN status = 'Pendente' THEN 1 ELSE 0 END), 0) as pending_count")
                ->selectRaw("COALESCE(SUM(CASE WHEN status = 'Aprovado' THEN amount ELSE 0 END), 0) as total_approved")
                ->selectRaw("COALESCE(SUM(CASE WHEN status = 'Descontado na Folha' THEN amount ELSE 0 END), 0) as total_deducted")
                ->first();
        }

        return [
            'month' => $month,
            'total_all' => round((float) ($row?->getAttribute('total_all') ?? 0), 2),
            'total_pending' => round((float) ($row?->getAttribute('total_pending') ?? 0), 2),
            'pending_count' => (int) ($row?->getAttribute('pending_count') ?? 0),
            'total_approved' => round((float) ($row?->getAttribute('total_approved') ?? 0), 2),
            'total_deducted' => round((float) ($row?->getAttribute('total_deducted') ?? 0), 2),
        ];
    }
}
