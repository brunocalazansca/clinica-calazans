<?php

namespace App\Repositories;

use App\Models\ClinicalDocument;
use App\Models\ClinicalVisit;
use App\Models\DocumentReview;
use App\Repositories\Contracts\DocumentReviewRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * @extends EloquentBaseRepository<DocumentReview>
 */
class DocumentReviewRepository extends EloquentBaseRepository implements DocumentReviewRepositoryInterface
{
    public function __construct(DocumentReview $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with(['reviewer:id,name', 'reviewable']);

        if (! empty($filters['scoped_doctor_id'])) {
            $doctorId = (string) $filters['scoped_doctor_id'];
            $reviewerId = isset($filters['scoped_reviewer_id']) ? (int) $filters['scoped_reviewer_id'] : null;

            $query->where(function (Builder $outer) use ($doctorId, $reviewerId): void {
                $outer->whereHasMorph(
                    'reviewable',
                    [ClinicalVisit::class, ClinicalDocument::class],
                    fn (Builder $q) => $q->where('doctor_id', $doctorId),
                );

                if ($reviewerId !== null) {
                    $outer->orWhere('reviewer_id', $reviewerId);
                }
            });
        }

        if (! empty($filters['status'])) {
            $query->where('status', (string) $filters['status']);
        }

        if (! empty($filters['reviewable_type'])) {
            $query->where('reviewable_type', (string) $filters['reviewable_type']);
        }

        if (! empty($filters['reviewable_id'])) {
            $query->where('reviewable_id', (string) $filters['reviewable_id']);
        }

        return $query->orderByDesc('created_at');
    }
}
