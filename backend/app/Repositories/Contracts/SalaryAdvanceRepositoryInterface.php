<?php

namespace App\Repositories\Contracts;

use App\Models\SalaryAdvance;
use Illuminate\Database\Eloquent\Collection;

/**
 * @extends BaseRepositoryInterface<SalaryAdvance>
 */
interface SalaryAdvanceRepositoryInterface extends BaseRepositoryInterface
{
    /**
     * @return Collection<int, SalaryAdvance>
     */
    public function getForMonth(string $month, ?string $employeeId = null): Collection;

    /**
     * Aggregates monthly salary advances by status directly in SQL.
     *
     * @return array{month: string, total_all: float, total_pending: float, pending_count: int, total_approved: float, total_deducted: float}
     */
    public function summarizeForMonth(string $month): array;
}
