<?php

namespace App\Repositories;

use App\Models\FinancialTransaction;
use App\Repositories\Contracts\FinancialTransactionRepositoryInterface;
use App\Support\SqlSanitizer;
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
        $query->with([
            'patient:id,full_name',
            'examCatalog:id,name,financial_category',
            'recorder:id,name',
        ]);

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
            $term = SqlSanitizer::likePattern((string) $filters['q']);
            $query->where(function (Builder $q) use ($term): void {
                $q->whereRaw("LOWER(COALESCE(item_label, '')) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereHas('patient', fn (Builder $p) => $p->whereRaw("LOWER(full_name) LIKE ? ESCAPE '!'", [$term]))
                    ->orWhereHas('examCatalog', fn (Builder $c) => $c->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$term]));
            });
        }

        return $query->orderByDesc('transaction_date')->orderByDesc('created_at');
    }

    public function getForDate(string $date): Collection
    {
        $query = $this->newQuery()->with([
            'patient:id,full_name',
            'examCatalog:id,name,financial_category',
            'recorder:id,name',
        ]);
        $this->whereDateColumn($query, 'transaction_date', '=', $date);

        return $query->orderBy('created_at')->get();
    }

    public function getBetweenDates(string $startDate, string $endDate): Collection
    {
        $query = $this->newQuery();
        $this->whereDateBetween($query, 'transaction_date', $startDate, $endDate);

        return $query->orderBy('transaction_date')->get();
    }

    public function getByExamResultId(string $examResultId): Collection
    {
        return $this->newQuery()
            ->where('exam_result_id', $examResultId)
            ->orderBy('created_at')
            ->get();
    }

    public function summarizeDaily(string $date): array
    {
        $query = $this->newQuery();
        $this->whereDateColumn($query, 'transaction_date', '=', $date);

        if ($query->getConnection()->getDriverName() === 'pgsql') {
            $row = $query
                ->selectRaw('COUNT(*) as receipts_count')
                ->selectRaw("COALESCE(SUM(amount) FILTER (WHERE payment_method = 'Dinheiro'), 0) as cash_amount")
                ->selectRaw("COALESCE(SUM(amount) FILTER (WHERE payment_method = 'Cartão'), 0) as card_amount")
                ->first();
        } else {
            $row = $query
                ->selectRaw('COUNT(*) as receipts_count')
                ->selectRaw("COALESCE(SUM(CASE WHEN payment_method = 'Dinheiro' THEN amount ELSE 0 END), 0) as cash_amount")
                ->selectRaw("COALESCE(SUM(CASE WHEN payment_method = 'Cartão' THEN amount ELSE 0 END), 0) as card_amount")
                ->first();
        }

        $cash = round((float) ($row?->getAttribute('cash_amount') ?? 0), 2);
        $card = round((float) ($row?->getAttribute('card_amount') ?? 0), 2);

        return [
            'cash' => $cash,
            'card' => $card,
            'total' => round($cash + $card, 2),
            'receipts_count' => (int) ($row?->getAttribute('receipts_count') ?? 0),
        ];
    }

    public function summarizePeriodSeries(string $startDate, string $endDate): array
    {
        return $this->summarizePeriodWithDaily($startDate, $endDate, $startDate)['finance_series'];
    }

    public function summarizePeriodWithDaily(string $startDate, string $endDate, string $targetDay): array
    {
        $query = $this->newQuery()
            ->selectRaw('transaction_date, financial_category, payment_method, COUNT(*) as receipts_count, COALESCE(SUM(amount), 0) as total_amount');
        $this->whereDateBetween($query, 'transaction_date', $startDate, $endDate);

        $rows = $query
            ->groupBy(['transaction_date', 'financial_category', 'payment_method'])
            ->orderBy('transaction_date')
            ->get();

        $merged = [];
        $dailyCash = 0.0;
        $dailyCard = 0.0;
        $dailyCount = 0;

        foreach ($rows as $row) {
            $day = substr((string) $row->getRawOriginal('transaction_date'), 0, 10);
            $category = (string) $row->getAttribute('financial_category');
            $payment = (string) $row->getAttribute('payment_method');
            $amount = round((float) $row->getAttribute('total_amount'), 2);
            $count = (int) $row->getAttribute('receipts_count');

            if ($day === $targetDay) {
                $dailyCount += $count;
                if ($payment === 'Dinheiro') {
                    $dailyCash = round($dailyCash + $amount, 2);
                } elseif ($payment === 'Cartão') {
                    $dailyCard = round($dailyCard + $amount, 2);
                }
            }

            $key = $day.'|'.$category.'|'.$payment;

            if (! isset($merged[$key])) {
                $merged[$key] = [
                    'transaction_date' => $day,
                    'financial_category' => $category,
                    'payment_method' => $payment,
                    'amount' => 0.0,
                ];
            }

            $merged[$key]['amount'] = round($merged[$key]['amount'] + $amount, 2);
        }

        return [
            'daily_revenue' => [
                'cash' => $dailyCash,
                'card' => $dailyCard,
                'total' => round($dailyCash + $dailyCard, 2),
                'receipts_count' => $dailyCount,
            ],
            'finance_series' => array_values($merged),
        ];
    }
}
