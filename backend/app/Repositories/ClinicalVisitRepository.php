<?php

namespace App\Repositories;

use App\Models\ClinicalVisit;
use App\Repositories\Contracts\ClinicalVisitRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

/**
 * @extends EloquentBaseRepository<ClinicalVisit>
 */
class ClinicalVisitRepository extends EloquentBaseRepository implements ClinicalVisitRepositoryInterface
{
    public function __construct(ClinicalVisit $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with(['patient:id,full_name', 'doctor:id,full_name,crm'])
            ->withCount('documents');

        if (! empty($filters['patient_id'])) {
            $query->where('patient_id', (string) $filters['patient_id']);
        }

        if (! empty($filters['doctor_id'])) {
            $query->where('doctor_id', (string) $filters['doctor_id']);
        }

        if (! empty($filters['status'])) {
            $query->where('status', (string) $filters['status']);
        }

        if (! empty($filters['date'])) {
            $this->whereDateColumn($query, 'visit_date', '=', (string) $filters['date']);
        }

        if (! empty($filters['q'])) {
            $term = '%'.strtolower((string) $filters['q']).'%';
            $query->where(function (Builder $sub) use ($term): void {
                $sub->whereRaw('LOWER(COALESCE(chief_complaint, \'\')) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(COALESCE(diagnosis, \'\')) LIKE ?', [$term])
                    ->orWhereHas('patient', function (Builder $p) use ($term): void {
                        $p->whereRaw('LOWER(full_name) LIKE ?', [$term]);
                    });
            });
        }

        return $query->orderByDesc('visit_date')->orderByDesc('created_at');
    }

    public function forPatient(string $patientId): Collection
    {
        return $this->newQuery()
            ->with(['doctor:id,full_name,crm'])
            ->withCount('documents')
            ->where('patient_id', $patientId)
            ->orderByDesc('visit_date')
            ->orderByDesc('created_at')
            ->get();
    }
}
