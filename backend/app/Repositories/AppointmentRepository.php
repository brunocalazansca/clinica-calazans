<?php

namespace App\Repositories;

use App\Models\Appointment;
use App\Repositories\Contracts\AppointmentRepositoryInterface;
use App\Support\SqlSanitizer;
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
        $query->with(['patient:id,full_name', 'doctor:id,full_name']);

        if (! empty($filters['patient_id'])) {
            $query->where('patient_id', $filters['patient_id']);
        }

        if (! empty($filters['doctor_id'])) {
            $query->where('doctor_id', $filters['doctor_id']);
        }

        if (! empty($filters['date'])) {
            $this->whereDateColumn($query, 'scheduled_date', '=', (string) $filters['date']);
        }

        if (! empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (! empty($filters['q'])) {
            $term = SqlSanitizer::likePattern((string) $filters['q']);
            $query->where(function (Builder $q) use ($term): void {
                $q->whereHas('patient', fn (Builder $p) => $p->whereRaw("LOWER(full_name) LIKE ? ESCAPE '!'", [$term]))
                    ->orWhereHas('doctor', fn (Builder $d) => $d->whereRaw("LOWER(full_name) LIKE ? ESCAPE '!'", [$term]))
                    ->orWhereRaw("LOWER(exam_or_consult_type) LIKE ? ESCAPE '!'", [$term]);
            });
        }

        return $query->orderByDesc('scheduled_date')->orderBy('scheduled_time');
    }

    public function getNonCancelledForDoctorOnDate(string $doctorId, string $date): Collection
    {
        $query = $this->newQuery()
            ->where('doctor_id', $doctorId)
            ->where('status', '!=', 'Cancelado');
        $this->whereDateColumn($query, 'scheduled_date', '=', $date);

        return $query->get();
    }

    public function slotExists(string $doctorId, string $date, string $time, ?string $ignoreId = null): bool
    {
        $normalized = substr($time, 0, 5);

        $query = $this->newQuery()
            ->where('doctor_id', $doctorId)
            ->where('status', '!=', 'Cancelado')
            ->where(function (Builder $q) use ($normalized, $time): void {
                $q->where('scheduled_time', $normalized)
                    ->orWhere('scheduled_time', $normalized.':00')
                    ->orWhere('scheduled_time', $time);
            });
        $this->whereDateColumn($query, 'scheduled_date', '=', $date);

        if ($ignoreId !== null) {
            $query->where('id', '!=', $ignoreId);
        }

        return $query->exists();
    }

    public function countDailySummary(string $date): array
    {
        $query = $this->newQuery();
        $this->whereDateColumn($query, 'scheduled_date', '=', $date);

        if ($query->getConnection()->getDriverName() === 'pgsql') {
            $row = $query
                ->selectRaw('COUNT(*) as total_count')
                ->selectRaw("COUNT(*) FILTER (WHERE status = 'Confirmado') as confirmed_count")
                ->selectRaw("COUNT(*) FILTER (WHERE status = 'Solicitado') as requested_count")
                ->first();
        } else {
            $row = $query
                ->selectRaw('COUNT(*) as total_count')
                ->selectRaw("COALESCE(SUM(CASE WHEN status = 'Confirmado' THEN 1 ELSE 0 END), 0) as confirmed_count")
                ->selectRaw("COALESCE(SUM(CASE WHEN status = 'Solicitado' THEN 1 ELSE 0 END), 0) as requested_count")
                ->first();
        }

        return [
            'total' => (int) ($row?->getAttribute('total_count') ?? 0),
            'confirmed' => (int) ($row?->getAttribute('confirmed_count') ?? 0),
            'requested' => (int) ($row?->getAttribute('requested_count') ?? 0),
        ];
    }
}
