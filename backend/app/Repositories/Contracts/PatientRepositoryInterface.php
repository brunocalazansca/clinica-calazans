<?php

namespace App\Repositories\Contracts;

use App\Models\Patient;

/**
 * @extends BaseRepositoryInterface<Patient>
 */
interface PatientRepositoryInterface extends BaseRepositoryInterface
{
    public function findByUserId(int $userId): ?Patient;
}
