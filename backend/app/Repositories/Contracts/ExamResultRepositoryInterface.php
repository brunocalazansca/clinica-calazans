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
}
