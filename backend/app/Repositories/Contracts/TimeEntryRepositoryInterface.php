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

    public function countOpenOnDate(string $date): int;
}
