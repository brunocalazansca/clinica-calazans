<?php

namespace App\Repositories\Contracts;

use App\Models\FinancialTransaction;
use Illuminate\Database\Eloquent\Collection;

/**
 * @extends BaseRepositoryInterface<FinancialTransaction>
 */
interface FinancialTransactionRepositoryInterface extends BaseRepositoryInterface
{
    /**
     * @return Collection<int, FinancialTransaction>
     */
    public function getForDate(string $date): Collection;

    /**
     * @return Collection<int, FinancialTransaction>
     */
    public function getBetweenDates(string $startDate, string $endDate): Collection;
}
