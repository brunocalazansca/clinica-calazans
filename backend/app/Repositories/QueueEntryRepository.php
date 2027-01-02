<?php

namespace App\Repositories;

use App\Models\QueueEntry;
use App\Repositories\Contracts\QueueEntryRepositoryInterface;
use App\Support\SqlSanitizer;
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
        $query->with([
            'patient:id,full_name,cpf',
            'doctor:id,full_name,specialty,crm',
            'creator:id,name',
            'clinicalVisit:id,queue_entry_id',
            'examResult:id,title,category,status,file_path',
        ]);

        if (! empty($filters['date'])) {
            $day = (string) $filters['date'];
            $nextDay = date('Y-m-d', strtotime($day.' +1 day'));
            $query->where('created_at', '>=', $day.' 00:00:00')
                ->where('created_at', '<', $nextDay.' 00:00:00');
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

        if (! empty($filters['exclude_service_types']) && is_array($filters['exclude_service_types'])) {
            $query->whereNotIn('service_type', $filters['exclude_service_types']);
        }

        if (! empty($filters['priority'])) {
            $query->where('priority', (string) $filters['priority']);
        }

        if (! empty($filters['q'])) {
            $term = SqlSanitizer::likePattern((string) $filters['q']);
            $query->whereHas('patient', function (Builder $sub) use ($term): void {
                $sub->whereRaw("LOWER(full_name) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereRaw("LOWER(COALESCE(cpf, '')) LIKE ? ESCAPE '!'", [$term]);
            });
        }

        return $query
            ->orderByRaw("CASE priority WHEN 'urgente' THEN 1 WHEN 'prioritario' THEN 2 ELSE 3 END")
            ->orderBy('created_at');
    }

    /**
     * @param  list<string>  $excludeServiceTypes
     */
    public function findNextWaiting(
        ?string $doctorId = null,
        ?string $date = null,
        array $excludeServiceTypes = [],
    ): ?QueueEntry {
        $query = $this->newQuery()
            ->with([
                'patient:id,full_name,cpf',
                'doctor:id,full_name,specialty,crm',
                'examResult:id,title,category,status,file_path',
            ])
            ->where('status', 'aguardando');

        if ($excludeServiceTypes !== []) {
            $query->whereNotIn('service_type', $excludeServiceTypes);
        }

        if ($doctorId) {
            $query->where('doctor_id', $doctorId);
        }

        if ($date) {
            $nextDay = date('Y-m-d', strtotime($date.' +1 day'));
            $query->where('created_at', '>=', $date.' 00:00:00')
                ->where('created_at', '<', $nextDay.' 00:00:00');
        }

        return $query
            ->orderByRaw("CASE priority WHEN 'urgente' THEN 1 WHEN 'prioritario' THEN 2 ELSE 3 END")
            ->orderBy('created_at')
            ->first();
    }
}
