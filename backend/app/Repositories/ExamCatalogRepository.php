<?php

namespace App\Repositories;

use App\Models\ExamCatalog;
use App\Repositories\Contracts\ExamCatalogRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * @extends EloquentBaseRepository<ExamCatalog>
 */
class ExamCatalogRepository extends EloquentBaseRepository implements ExamCatalogRepositoryInterface
{
    public function __construct(ExamCatalog $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        if (! empty($filters['q'])) {
            $term = '%'.strtolower((string) $filters['q']).'%';
            $query->whereRaw('LOWER(name) LIKE ?', [$term]);
        }

        $category = $filters['category'] ?? $filters['financial_category'] ?? null;
        if (! empty($category)) {
            $query->where('financial_category', $category);
        }

        if (isset($filters['active']) && $filters['active'] !== '') {
            $query->where('active', filter_var($filters['active'], FILTER_VALIDATE_BOOLEAN));
        }

        return $query->orderBy('name');
    }

    public function findActiveOrFail(string $id): ExamCatalog
    {
        return $this->newQuery()
            ->where('active', true)
            ->findOrFail($id);
    }
}
