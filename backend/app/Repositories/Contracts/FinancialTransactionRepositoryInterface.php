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

    /**
     * Aggregates daily cash/card revenue and receipt count directly in SQL.
     *
     * @return array{cash: float, card: float, total: float, receipts_count: int}
     */
    public function summarizeDaily(string $date): array;

    /**
     * Aggregates revenue series grouped by date, category and payment method in SQL.
     *
     * @return array<int, array{transaction_date: string, financial_category: string, payment_method: string, amount: float}>
     */
    public function summarizePeriodSeries(string $startDate, string $endDate): array;
}
