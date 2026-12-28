<?php

namespace App\Repositories;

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
