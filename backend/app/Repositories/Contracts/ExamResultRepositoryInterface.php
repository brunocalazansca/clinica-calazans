<?php

namespace App\Repositories\Contracts;

use App\Models\ExamResult;

/**
 * @extends BaseRepositoryInterface<ExamResult>
 */
interface ExamResultRepositoryInterface extends BaseRepositoryInterface
{
    public function countReleasedOnDate(string $date): int;

    public function countInAnalysis(): int;

    /**
     * Single-query dashboard aggregation returning both released-on-date and pending-in-analysis counts.
     *
     * @return array{released_on_date: int, in_analysis: int}
     */
    public function summarizeDashboard(string $date): array;
}
