<?php

namespace App\Repositories;

use App\Models\ClinicalDocument;
use App\Models\ClinicalVisit;
use App\Models\RecordCorrection;
use App\Repositories\Contracts\RecordCorrectionRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * @extends EloquentBaseRepository<RecordCorrection>
 */
class RecordCorrectionRepository extends EloquentBaseRepository implements RecordCorrectionRepositoryInterface
{
    public function __construct(RecordCorrection $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with(['requester:id,name', 'applier:id,name', 'correctable']);

        if (! empty($filters['doctor_id'])) {
            $doctorId = (string) $filters['doctor_id'];
            $query->whereHasMorph(
                'correctable',
                [ClinicalVisit::class, ClinicalDocument::class],
                fn (Builder $q) => $q->where('doctor_id', $doctorId),
            );
        }

        if (! empty($filters['correctable_type'])) {
            $query->where('correctable_type', (string) $filters['correctable_type']);
        }

        if (! empty($filters['correctable_id'])) {
            $query->where('correctable_id', (string) $filters['correctable_id']);
        }

        if (isset($filters['pending']) && filter_var($filters['pending'], FILTER_VALIDATE_BOOLEAN)) {
            $query->whereNull('applied_at');
        }

        return $query->orderByDesc('created_at');
    }
}
