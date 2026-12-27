<?php

namespace App\Repositories;

use App\Models\MedicationMovement;
use App\Repositories\Contracts\MedicationMovementRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * @extends EloquentBaseRepository<MedicationMovement>
 */
class MedicationMovementRepository extends EloquentBaseRepository implements MedicationMovementRepositoryInterface
{
    public function __construct(MedicationMovement $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with(['medication', 'user', 'patient', 'financialTransaction']);

        if (! empty($filters['medication_id'])) {
            $query->where('medication_id', (string) $filters['medication_id']);
        }

        if (! empty($filters['type'])) {
            $query->where('type', strtolower((string) $filters['type']));
        }

        if (array_key_exists('is_internal_use', $filters) && $filters['is_internal_use'] !== null && $filters['is_internal_use'] !== '') {
            $parsedInternal = filter_var($filters['is_internal_use'], FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
            if ($parsedInternal !== null) {
                $query->where('is_internal_use', $parsedInternal);
            }
        }

        if (! empty($filters['patient_id'])) {
            $query->where('patient_id', (string) $filters['patient_id']);
        }

        $startDate = $filters['start_date'] ?? $filters['date_from'] ?? null;
        if (! empty($startDate)) {
            $query->where('movement_at', '>=', (string) $startDate.' 00:00:00');
        }

        $endDate = $filters['end_date'] ?? $filters['date_to'] ?? null;
        if (! empty($endDate)) {
            $query->where('movement_at', '<=', (string) $endDate.' 23:59:59');
        }

        if (! empty($filters['q'])) {
            $term = '%'.strtolower((string) $filters['q']).'%';
            $query->where(function (Builder $sub) use ($term): void {
                $sub->whereRaw("LOWER(COALESCE(reason, '')) LIKE ?", [$term])
                    ->orWhereRaw("LOWER(COALESCE(batch_number, '')) LIKE ?", [$term])
                    ->orWhereHas('medication', fn (Builder $m) => $m->whereRaw('LOWER(name) LIKE ?', [$term]))
                    ->orWhereHas('patient', fn (Builder $p) => $p->whereRaw('LOWER(full_name) LIKE ?', [$term]));
            });
        }

        return $query->orderByDesc('movement_at')->orderByDesc('created_at');
    }

    public function summaryStats(
        string $todayStart,
        string $tomorrowStart,
        string $monthStart,
        string $nextMonthStart,
        ?bool $isInternalUse = null,
    ): array {
        $todayQuery = $this->newQuery()
            ->where('movement_at', '>=', $todayStart)
            ->where('movement_at', '<', $tomorrowStart);

        $monthlyQuery = $this->newQuery()
            ->where('movement_at', '>=', $monthStart)
            ->where('movement_at', '<', $nextMonthStart);

        if ($isInternalUse !== null) {
            $todayQuery->where('is_internal_use', $isInternalUse);
            $monthlyQuery->where('is_internal_use', $isInternalUse);
        }

        $todayCount = $todayQuery->count();

        $monthly = $monthlyQuery
            ->selectRaw("COALESCE(SUM(CASE WHEN type = 'entrada' THEN quantity ELSE 0 END), 0) as entries_qty")
            ->selectRaw("COALESCE(SUM(CASE WHEN type = 'entrada' THEN total_price ELSE 0 END), 0) as entries_val")
            ->selectRaw("COALESCE(SUM(CASE WHEN type = 'saida' THEN quantity ELSE 0 END), 0) as exits_qty")
            ->selectRaw("COALESCE(SUM(CASE WHEN type = 'saida' THEN total_price ELSE 0 END), 0) as exits_val")
            ->selectRaw("COALESCE(SUM(CASE WHEN type = 'saida' AND NOT is_internal_use THEN total_price ELSE 0 END), 0) as sale_exits_val")
            ->selectRaw("COALESCE(SUM(CASE WHEN type = 'saida' AND is_internal_use THEN total_price ELSE 0 END), 0) as internal_exits_val")
            ->first();

        return [
            'movements_today_count' => $todayCount,
            'monthly_entries_quantity' => (int) ($monthly?->entries_qty ?? 0),
            'monthly_entries_value' => round((float) ($monthly?->entries_val ?? 0), 2),
            'monthly_exits_quantity' => (int) ($monthly?->exits_qty ?? 0),
            'monthly_exits_value' => round((float) ($monthly?->exits_val ?? 0), 2),
            'monthly_sale_exits_value' => round((float) ($monthly?->sale_exits_val ?? 0), 2),
            'monthly_internal_exits_value' => round((float) ($monthly?->internal_exits_val ?? 0), 2),
        ];
    }
}
