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
}
