<?php

namespace App\Repositories;

use App\Models\FinancialTransaction;
use App\Repositories\Contracts\FinancialTransactionRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;

/**
 * @extends EloquentBaseRepository<FinancialTransaction>
 */
class FinancialTransactionRepository extends EloquentBaseRepository implements FinancialTransactionRepositoryInterface
{
    public function __construct(FinancialTransaction $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with(['patient', 'examCatalog']);

        if (! empty($filters['date'])) {
            $query->whereDate('transaction_date', $filters['date']);
        }

        if (! empty($filters['category'])) {
            $query->where('financial_category', $filters['category']);
        }

        if (! empty($filters['payment'])) {
            $query->where('payment_method', $filters['payment']);
        }

        if (! empty($filters['patient_id'])) {
            $query->where('patient_id', $filters['patient_id']);
        }

        if (! empty($filters['q'])) {
            $term = '%'.strtolower((string) $filters['q']).'%';
            $query->where(function (Builder $q) use ($term): void {
                $q->whereHas('patient', fn (Builder $p) => $p->whereRaw('LOWER(full_name) LIKE ?', [$term]))
                    ->orWhereHas('examCatalog', fn (Builder $c) => $c->whereRaw('LOWER(name) LIKE ?', [$term]));
            });
        }

        return $query->orderByDesc('transaction_date')->orderByDesc('created_at');
    }

    public function getForDate(string $date): Collection
    {
        return $this->newQuery()
            ->with(['patient', 'examCatalog'])
            ->whereDate('transaction_date', $date)
            ->orderBy('created_at')
            ->get();
    }

    public function getBetweenDates(string $startDate, string $endDate): Collection
    {
        return $this->newQuery()
            ->whereDate('transaction_date', '>=', $startDate)
            ->whereDate('transaction_date', '<=', $endDate)
            ->orderBy('transaction_date')
            ->get();
    }
}
