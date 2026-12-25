<?php

namespace App\Repositories\Contracts;

use App\Models\Doctor;

/**
 * @extends BaseRepositoryInterface<Doctor>
 */
interface DoctorRepositoryInterface extends BaseRepositoryInterface
{
    public function findByUserId(int $userId): ?Doctor;
}
