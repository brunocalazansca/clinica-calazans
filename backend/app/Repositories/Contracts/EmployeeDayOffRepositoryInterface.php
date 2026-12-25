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

    public function sumApprovedHoursDeducted(string $employeeId, ?string $ignoreDayOffId = null): int;
}
