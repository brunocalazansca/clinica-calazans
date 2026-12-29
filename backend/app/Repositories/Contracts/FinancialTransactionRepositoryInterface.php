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
     * @return Collection<int, FinancialTransaction>
     */
    public function getByExamResultId(string $examResultId): Collection;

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

    /**
     * Computes both the period series and daily revenue for `$targetDay` in a single SQL round-trip.
     *
     * @return array{
     *     daily_revenue: array{cash: float, card: float, total: float, receipts_count: int},
     *     finance_series: array<int, array{transaction_date: string, financial_category: string, payment_method: string, amount: float}>
     * }
     */
    public function summarizePeriodWithDaily(string $startDate, string $endDate, string $targetDay): array;
}
