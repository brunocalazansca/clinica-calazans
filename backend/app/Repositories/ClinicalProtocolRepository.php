<?php

namespace App\Repositories;

use App\Models\ClinicalProtocol;
use App\Repositories\Contracts\ClinicalProtocolRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * @extends EloquentBaseRepository<ClinicalProtocol>
 */
class ClinicalProtocolRepository extends EloquentBaseRepository implements ClinicalProtocolRepositoryInterface
{
    public function __construct(ClinicalProtocol $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with('creator:id,name');

        if (! empty($filters['category'])) {
            $query->where('category', (string) $filters['category']);
        }

        if (! empty($filters['specialty'])) {
            $term = '%'.strtolower((string) $filters['specialty']).'%';
            $query->whereRaw('LOWER(COALESCE(specialty, \'\')) LIKE ?', [$term]);
        }

        if (isset($filters['active']) && $filters['active'] !== '') {
            $query->where('active', filter_var($filters['active'], FILTER_VALIDATE_BOOLEAN));
        }

        if (! empty($filters['q'])) {
            $term = '%'.strtolower((string) $filters['q']).'%';
            $query->where(function (Builder $sub) use ($term): void {
                $sub->whereRaw('LOWER(title) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(COALESCE(specialty, \'\')) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(content_template) LIKE ?', [$term]);
            });
        }

        return $query->orderBy('title');
    }
}
