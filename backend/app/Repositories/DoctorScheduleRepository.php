<?php

namespace App\Repositories;

use App\Models\DoctorSchedule;
use App\Repositories\Contracts\DoctorScheduleRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

/**
 * @extends EloquentBaseRepository<DoctorSchedule>
 */
class DoctorScheduleRepository extends EloquentBaseRepository implements DoctorScheduleRepositoryInterface
{
    public function __construct(DoctorSchedule $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with('doctor');

        if (! empty($filters['doctor_id'])) {
            $query->where('doctor_id', $filters['doctor_id']);
        }

        if (isset($filters['active']) && $filters['active'] !== '') {
            $query->where('active', filter_var($filters['active'], FILTER_VALIDATE_BOOLEAN));
        }

        if (isset($filters['has_ultrasound']) && $filters['has_ultrasound'] !== '') {
            $query->where('has_ultrasound', filter_var($filters['has_ultrasound'], FILTER_VALIDATE_BOOLEAN));
        }

        if (! empty($filters['specific_date'])) {
            $query->whereDate('specific_date', $filters['specific_date']);
        }

        return $query->orderByDesc('specific_date')->orderBy('day_of_week')->orderBy('start_time');
    }

    public function getActiveForDoctorOnDate(string $doctorId, string $date, int $dayOfWeek): Collection
    {
        return $this->newQuery()
            ->where('doctor_id', $doctorId)
            ->where('active', true)
            ->whereHas('doctor', fn (Builder $q) => $q->where('active', true))
            ->where(function (Builder $q) use ($date, $dayOfWeek): void {
                $q->whereDate('specific_date', $date)
                    ->orWhere(function (Builder $recur) use ($dayOfWeek): void {
                        $recur->whereNull('specific_date')
                            ->where('day_of_week', $dayOfWeek);
                    });
            })
            ->orderBy('start_time')
            ->get();
    }

    public function hasActiveUltrasoundOnDate(string $date, int $dayOfWeek): bool
    {
        return $this->newQuery()
            ->where('active', true)
            ->where('has_ultrasound', true)
            ->where(function (Builder $q) use ($date, $dayOfWeek): void {
                $q->whereDate('specific_date', $date)
                    ->orWhere(function (Builder $recur) use ($dayOfWeek): void {
                        $recur->whereNull('specific_date')
                            ->where('day_of_week', $dayOfWeek);
                    });
            })
            ->exists();
    }
}
