<?php

namespace App\Repositories;

use App\Models\QueueEntry;
use App\Repositories\Contracts\QueueEntryRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * @extends EloquentBaseRepository<QueueEntry>
 */
class QueueEntryRepository extends EloquentBaseRepository implements QueueEntryRepositoryInterface
{
    public function __construct(QueueEntry $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with(['patient', 'doctor', 'appointment', 'creator', 'clinicalVisit']);

        if (! empty($filters['date'])) {
            $query->whereDate('created_at', (string) $filters['date']);
        }

        if (! empty($filters['status'])) {
            $query->where('status', (string) $filters['status']);
        }

        if (! empty($filters['doctor_id'])) {
            $query->where('doctor_id', (string) $filters['doctor_id']);
        }

        if (! empty($filters['service_type'])) {
            $query->where('service_type', (string) $filters['service_type']);
        }

        if (! empty($filters['priority'])) {
            $query->where('priority', (string) $filters['priority']);
        }

        if (! empty($filters['q'])) {
            $term = '%'.strtolower((string) $filters['q']).'%';
            $query->whereHas('patient', function (Builder $sub) use ($term): void {
                $sub->whereRaw('LOWER(full_name) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(cpf) LIKE ?', [$term]);
            });
        }

        return $query
            ->orderByRaw("CASE priority WHEN 'urgente' THEN 1 WHEN 'prioritario' THEN 2 ELSE 3 END")
            ->orderBy('created_at');
    }

    public function findNextWaiting(?string $doctorId = null, ?string $date = null): ?QueueEntry
    {
        $query = $this->newQuery()
            ->with(['patient', 'doctor'])
            ->where('status', 'aguardando');

        if ($doctorId) {
            $query->where('doctor_id', $doctorId);
        }

        if ($date) {
            $query->whereDate('created_at', $date);
        }

        return $query
            ->orderByRaw("CASE priority WHEN 'urgente' THEN 1 WHEN 'prioritario' THEN 2 ELSE 3 END")
            ->orderBy('created_at')
            ->first();
    }
}
