<?php

namespace App\Repositories\Contracts;

use App\Models\Appointment;
use Illuminate\Database\Eloquent\Collection;

/**
 * @extends BaseRepositoryInterface<Appointment>
 */
interface AppointmentRepositoryInterface extends BaseRepositoryInterface
{
    /**
     * @return Collection<int, Appointment>
     */
    public function getNonCancelledForDoctorOnDate(string $doctorId, string $date): Collection;

    public function slotExists(string $doctorId, string $date, string $time, ?string $ignoreId = null): bool;

    /**
     * @return array{total: int, confirmed: int, requested: int}
     */
    public function countDailySummary(string $date): array;
}
