<?php

namespace App\Repositories;

use App\Models\CashClosing;
use App\Repositories\Contracts\CashClosingRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * @extends EloquentBaseRepository<CashClosing>
 */
class CashClosingRepository extends EloquentBaseRepository implements CashClosingRepositoryInterface
{
    public function __construct(CashClosing $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        if (! empty($filters['date'])) {
            $query->whereDate('closing_date', $filters['date']);
        }

        if (! empty($filters['month'])) {
            $start = $filters['month'].'-01';
            $end = date('Y-m-t', strtotime($start));
            $query->whereDate('closing_date', '>=', $start)
                ->whereDate('closing_date', '<=', $end);
        }

        return $query->orderByDesc('closing_date');
    }

    public function existsForDate(string $date): bool
    {
        return $this->newQuery()->whereDate('closing_date', $date)->exists();
    }

    public function findByDate(string $date): ?CashClosing
    {
        return $this->newQuery()->whereDate('closing_date', $date)->first();
    }
}
