<?php

namespace App\Repositories\Contracts;

use App\Models\TimeEntry;

/**
 * @extends BaseRepositoryInterface<TimeEntry>
 */
interface TimeEntryRepositoryInterface extends BaseRepositoryInterface
{
    public function findForEmployeeOnDate(string $employeeId, string $date): ?TimeEntry;

    public function sumOvertimeMinutes(string $employeeId): int;

    /**
     * Batch sums overtime minutes grouped by `employee_id` in one query.
     *
     * @param  list<string>|null  $employeeIds
     * @return array<string, int>
     */
    public function sumOvertimeMinutesByEmployee(?array $employeeIds = null): array;

    public function countOpenOnDate(string $date): int;
}
