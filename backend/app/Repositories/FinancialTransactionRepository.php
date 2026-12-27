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
        $query->with(['patient', 'examCatalog', 'recorder']);

        if (! empty($filters['date'])) {
            $this->whereDateColumn($query, 'transaction_date', '=', (string) $filters['date']);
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
                $q->whereRaw("LOWER(COALESCE(item_label, '')) LIKE ?", [$term])
                    ->orWhereHas('patient', fn (Builder $p) => $p->whereRaw('LOWER(full_name) LIKE ?', [$term]))
                    ->orWhereHas('examCatalog', fn (Builder $c) => $c->whereRaw('LOWER(name) LIKE ?', [$term]));
            });
        }

        return $query->orderByDesc('transaction_date')->orderByDesc('created_at');
    }

    public function getForDate(string $date): Collection
    {
        $query = $this->newQuery()->with(['patient', 'examCatalog', 'recorder']);
        $this->whereDateColumn($query, 'transaction_date', '=', $date);

        return $query->orderBy('created_at')->get();
    }

    public function getBetweenDates(string $startDate, string $endDate): Collection
    {
        $query = $this->newQuery();
        $this->whereDateBetween($query, 'transaction_date', $startDate, $endDate);

        return $query->orderBy('transaction_date')->get();
    }

    public function summarizeDaily(string $date): array
    {
        $query = $this->newQuery()
            ->selectRaw('payment_method, COUNT(*) as receipts_count, COALESCE(SUM(amount), 0) as total_amount');
        $this->whereDateColumn($query, 'transaction_date', '=', $date);

        $rows = $query->groupBy('payment_method')->get();

        $cash = 0.0;
        $card = 0.0;
        $count = 0;

        foreach ($rows as $row) {
            $amount = round((float) $row->getAttribute('total_amount'), 2);
            $count += (int) $row->getAttribute('receipts_count');

            if ($row->getAttribute('payment_method') === 'Dinheiro') {
                $cash = $amount;
            } elseif ($row->getAttribute('payment_method') === 'Cartão') {
                $card = $amount;
            }
        }

        return [
            'cash' => $cash,
            'card' => $card,
            'total' => round($cash + $card, 2),
            'receipts_count' => $count,
        ];
    }

    public function summarizePeriodSeries(string $startDate, string $endDate): array
    {
        $query = $this->newQuery()
            ->selectRaw('transaction_date, financial_category, payment_method, COALESCE(SUM(amount), 0) as total_amount');
        $this->whereDateBetween($query, 'transaction_date', $startDate, $endDate);

        $rows = $query
            ->groupBy(['transaction_date', 'financial_category', 'payment_method'])
            ->orderBy('transaction_date')
            ->get();

        $merged = [];
        foreach ($rows as $row) {
            $day = substr((string) $row->getRawOriginal('transaction_date'), 0, 10);
            $category = (string) $row->getAttribute('financial_category');
            $payment = (string) $row->getAttribute('payment_method');
            $key = $day.'|'.$category.'|'.$payment;

            if (! isset($merged[$key])) {
                $merged[$key] = [
                    'transaction_date' => $day,
                    'financial_category' => $category,
                    'payment_method' => $payment,
                    'amount' => 0.0,
                ];
            }

            $merged[$key]['amount'] = round($merged[$key]['amount'] + (float) $row->getAttribute('total_amount'), 2);
        }

        return array_values($merged);
    }
}
