<?php

namespace App\Repositories\Contracts;

use App\Models\DoctorSchedule;
use Illuminate\Database\Eloquent\Collection;

/**
 * @extends BaseRepositoryInterface<DoctorSchedule>
 */
interface DoctorScheduleRepositoryInterface extends BaseRepositoryInterface
{
    /**
     * @return Collection<int, DoctorSchedule>
     */
    public function getActiveForDoctorOnDate(string $doctorId, string $date, int $dayOfWeek): Collection;

    public function hasActiveUltrasoundOnDate(string $date, int $dayOfWeek): bool;

    /**
     * Fetches all active ultrasound schedules (both recurring and dated within the range) in one query.
     *
     * @return Collection<int, DoctorSchedule>
     */
    public function getActiveUltrasoundSchedulesInRange(string $startDate, string $endDate): Collection;
}
