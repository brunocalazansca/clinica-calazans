<?php

namespace App\Repositories;

use App\Models\MedicationMovement;
use App\Repositories\Contracts\MedicationMovementRepositoryInterface;
use App\Support\SqlSanitizer;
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
        $query->with([
            'medication:id,name,unit,is_internal_use',
            'user:id,name',
            'patient:id,full_name',
            'financialTransaction:id,medication_movement_id,payment_method',
        ]);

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
            $term = SqlSanitizer::likePattern((string) $filters['q']);
            $query->where(function (Builder $sub) use ($term): void {
                $sub->whereRaw("LOWER(COALESCE(reason, '')) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereRaw("LOWER(COALESCE(batch_number, '')) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereHas('medication', fn (Builder $m) => $m->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$term]))
                    ->orWhereHas('patient', fn (Builder $p) => $p->whereRaw("LOWER(full_name) LIKE ? ESCAPE '!'", [$term]));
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
        $rangeStart = min($todayStart, $monthStart);
        $rangeEnd = max($tomorrowStart, $nextMonthStart);

        $query = $this->newQuery()
            ->where('movement_at', '>=', $rangeStart)
            ->where('movement_at', '<', $rangeEnd);

        if ($isInternalUse !== null) {
            $query->where('is_internal_use', $isInternalUse);
        }

        if ($query->getConnection()->getDriverName() === 'pgsql') {
            $row = $query
                ->selectRaw('COUNT(*) FILTER (WHERE movement_at >= ? AND movement_at < ?) as today_count', [$todayStart, $tomorrowStart])
                ->selectRaw("COALESCE(SUM(quantity) FILTER (WHERE movement_at >= ? AND movement_at < ? AND type = 'entrada'), 0) as entries_qty", [$monthStart, $nextMonthStart])
                ->selectRaw("COALESCE(SUM(total_price) FILTER (WHERE movement_at >= ? AND movement_at < ? AND type = 'entrada'), 0) as entries_val", [$monthStart, $nextMonthStart])
                ->selectRaw("COALESCE(SUM(quantity) FILTER (WHERE movement_at >= ? AND movement_at < ? AND type = 'saida'), 0) as exits_qty", [$monthStart, $nextMonthStart])
                ->selectRaw("COALESCE(SUM(total_price) FILTER (WHERE movement_at >= ? AND movement_at < ? AND type = 'saida'), 0) as exits_val", [$monthStart, $nextMonthStart])
                ->selectRaw("COALESCE(SUM(total_price) FILTER (WHERE movement_at >= ? AND movement_at < ? AND type = 'saida' AND NOT is_internal_use), 0) as sale_exits_val", [$monthStart, $nextMonthStart])
                ->selectRaw("COALESCE(SUM(total_price) FILTER (WHERE movement_at >= ? AND movement_at < ? AND type = 'saida' AND is_internal_use), 0) as internal_exits_val", [$monthStart, $nextMonthStart])
                ->first();
        } else {
            $row = $query
                ->selectRaw('COALESCE(SUM(CASE WHEN movement_at >= ? AND movement_at < ? THEN 1 ELSE 0 END), 0) as today_count', [$todayStart, $tomorrowStart])
                ->selectRaw("COALESCE(SUM(CASE WHEN movement_at >= ? AND movement_at < ? AND type = 'entrada' THEN quantity ELSE 0 END), 0) as entries_qty", [$monthStart, $nextMonthStart])
                ->selectRaw("COALESCE(SUM(CASE WHEN movement_at >= ? AND movement_at < ? AND type = 'entrada' THEN total_price ELSE 0 END), 0) as entries_val", [$monthStart, $nextMonthStart])
                ->selectRaw("COALESCE(SUM(CASE WHEN movement_at >= ? AND movement_at < ? AND type = 'saida' THEN quantity ELSE 0 END), 0) as exits_qty", [$monthStart, $nextMonthStart])
                ->selectRaw("COALESCE(SUM(CASE WHEN movement_at >= ? AND movement_at < ? AND type = 'saida' THEN total_price ELSE 0 END), 0) as exits_val", [$monthStart, $nextMonthStart])
                ->selectRaw("COALESCE(SUM(CASE WHEN movement_at >= ? AND movement_at < ? AND type = 'saida' AND NOT is_internal_use THEN total_price ELSE 0 END), 0) as sale_exits_val", [$monthStart, $nextMonthStart])
                ->selectRaw("COALESCE(SUM(CASE WHEN movement_at >= ? AND movement_at < ? AND type = 'saida' AND is_internal_use THEN total_price ELSE 0 END), 0) as internal_exits_val", [$monthStart, $nextMonthStart])
                ->first();
        }

        return [
            'movements_today_count' => (int) ($row?->getAttribute('today_count') ?? 0),
            'monthly_entries_quantity' => (int) ($row?->getAttribute('entries_qty') ?? 0),
            'monthly_entries_value' => round((float) ($row?->getAttribute('entries_val') ?? 0), 2),
            'monthly_exits_quantity' => (int) ($row?->getAttribute('exits_qty') ?? 0),
            'monthly_exits_value' => round((float) ($row?->getAttribute('exits_val') ?? 0), 2),
            'monthly_sale_exits_value' => round((float) ($row?->getAttribute('sale_exits_val') ?? 0), 2),
            'monthly_internal_exits_value' => round((float) ($row?->getAttribute('internal_exits_val') ?? 0), 2),
        ];
    }
}
