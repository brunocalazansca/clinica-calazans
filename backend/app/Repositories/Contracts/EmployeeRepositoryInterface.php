<?php

namespace App\Repositories\Contracts;

use App\Models\Employee;
use Illuminate\Database\Eloquent\Collection;

/**
 * @extends BaseRepositoryInterface<Employee>
 */
interface EmployeeRepositoryInterface extends BaseRepositoryInterface
{
    public function findByUserId(int $userId): ?Employee;

    public function findActiveByUserId(int $userId): ?Employee;

    /**
     * @return Collection<int, Employee>
     */
    public function getActiveReceptionists(): Collection;

    public function countActiveReceptionists(): int;

    public function countActive(): int;

    /**
     * Single-query aggregation returning total active employees and active receptionists.
     *
     * @return array{active_employees: int, active_receptionists: int}
     */
    public function countDashboardStats(): array;
}
