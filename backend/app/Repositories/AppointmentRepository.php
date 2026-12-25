<?php

namespace App\Repositories;

use App\Models\Appointment;
use App\Repositories\Contracts\AppointmentRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

/**
 * @extends EloquentBaseRepository<Appointment>
 */
class AppointmentRepository extends EloquentBaseRepository implements AppointmentRepositoryInterface
{
    public function __construct(Appointment $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with(['patient', 'doctor']);

        if (! empty($filters['patient_id'])) {
            $query->where('patient_id', $filters['patient_id']);
        }

        if (! empty($filters['doctor_id'])) {
            $query->where('doctor_id', $filters['doctor_id']);
        }

        if (! empty($filters['date'])) {
            $query->whereDate('scheduled_date', $filters['date']);
        }

        if (! empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (! empty($filters['q'])) {
            $term = '%'.strtolower((string) $filters['q']).'%';
            $query->where(function (Builder $q) use ($term): void {
                $q->whereHas('patient', fn (Builder $p) => $p->whereRaw('LOWER(full_name) LIKE ?', [$term]))
                    ->orWhereHas('doctor', fn (Builder $d) => $d->whereRaw('LOWER(full_name) LIKE ?', [$term]))
                    ->orWhereRaw('LOWER(exam_or_consult_type) LIKE ?', [$term]);
            });
        }

        return $query->orderByDesc('scheduled_date')->orderBy('scheduled_time');
    }

    public function getNonCancelledForDoctorOnDate(string $doctorId, string $date): Collection
    {
        return $this->newQuery()
            ->where('doctor_id', $doctorId)
            ->whereDate('scheduled_date', $date)
            ->where('status', '!=', 'Cancelado')
            ->get();
    }

    public function slotExists(string $doctorId, string $date, string $time, ?string $ignoreId = null): bool
    {
        $normalized = substr($time, 0, 5);

        $query = $this->newQuery()
            ->where('doctor_id', $doctorId)
            ->whereDate('scheduled_date', $date)
            ->where('status', '!=', 'Cancelado')
            ->where(function (Builder $q) use ($normalized, $time): void {
                $q->where('scheduled_time', $normalized)
                    ->orWhere('scheduled_time', $normalized.':00')
                    ->orWhere('scheduled_time', $time);
            });

        if ($ignoreId !== null) {
            $query->where('id', '!=', $ignoreId);
        }

        return $query->exists();
    }

    public function countDailySummary(string $date): array
    {
        $rows = $this->newQuery()
            ->whereDate('scheduled_date', $date)
            ->get(['status']);

        return [
            'total' => $rows->count(),
            'confirmed' => $rows->where('status', 'Confirmado')->count(),
            'requested' => $rows->where('status', 'Solicitado')->count(),
        ];
    }
}
