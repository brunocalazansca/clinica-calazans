<?php

namespace App\Repositories;

use App\Models\ClinicalDocument;
use App\Repositories\Contracts\ClinicalDocumentRepositoryInterface;
use App\Support\SqlSanitizer;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

/**
 * @extends EloquentBaseRepository<ClinicalDocument>
 */
class ClinicalDocumentRepository extends EloquentBaseRepository implements ClinicalDocumentRepositoryInterface
{
    public function __construct(ClinicalDocument $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with([
            'patient:id,full_name',
            'doctor:id,full_name,crm,specialty',
            'creator:id,name',
        ]);

        if (! empty($filters['patient_id'])) {
            $query->where('patient_id', (string) $filters['patient_id']);
        }

        if (! empty($filters['visit_id'])) {
            $query->where('visit_id', (string) $filters['visit_id']);
        }

        if (! empty($filters['doctor_id'])) {
            $query->where('doctor_id', (string) $filters['doctor_id']);
        }

        if (! empty($filters['type'])) {
            $query->where('type', (string) $filters['type']);
        }

        if (! empty($filters['q'])) {
            $term = SqlSanitizer::likePattern((string) $filters['q']);
            $query->where(function (Builder $sub) use ($term): void {
                $sub->whereRaw("LOWER(title) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereRaw("LOWER(content) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereHas('patient', function (Builder $p) use ($term): void {
                        $p->whereRaw("LOWER(full_name) LIKE ? ESCAPE '!'", [$term]);
                    });
            });
        }

        return $query->orderByDesc('issued_at')->orderByDesc('created_at');
    }

    public function forPatient(string $patientId): Collection
    {
        return $this->newQuery()
            ->with(['doctor:id,full_name,crm,specialty', 'creator:id,name'])
            ->where('patient_id', $patientId)
            ->orderByDesc('issued_at')
            ->orderByDesc('created_at')
            ->get();
    }
}
