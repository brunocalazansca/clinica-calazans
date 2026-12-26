<?php

namespace App\Repositories\Contracts;

use App\Models\EmployeeDayOff;

/**
 * @extends BaseRepositoryInterface<EmployeeDayOff>
 */
interface EmployeeDayOffRepositoryInterface extends BaseRepositoryInterface
{
    public function existsForEmployeeOnDate(string $employeeId, string $date, ?string $ignoreId = null): bool;

    public function countApprovedReceptionistsOffOnDate(string $date, ?string $excludeEmployeeId = null, ?string $ignoreDayOffId = null): int;

    /**
     * Batch counts distinct approved receptionists off per date (`Y-m-d => count`) in one query.
     *
     * @return array<string, int>
     */
    public function countApprovedReceptionistsOffByDateRange(string $startDate, string $endDate): array;

    public function sumApprovedHoursDeducted(string $employeeId, ?string $ignoreDayOffId = null): int;

    /**
     * Batch sums approved deducted hours grouped by `employee_id` in one query.
     *
     * @param  list<string>|null  $employeeIds
     * @return array<string, int>
     */
    public function sumApprovedHoursDeductedByEmployee(?array $employeeIds = null): array;
}
