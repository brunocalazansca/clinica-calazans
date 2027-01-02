<?php

namespace App\Repositories;

use App\Models\Medication;
use App\Repositories\Contracts\MedicationRepositoryInterface;
use App\Support\SqlSanitizer;
use Illuminate\Database\Eloquent\Builder;

/**
 * @extends EloquentBaseRepository<Medication>
 */
class MedicationRepository extends EloquentBaseRepository implements MedicationRepositoryInterface
{
    public function __construct(Medication $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $includeInactive = filter_var($filters['include_inactive'] ?? false, FILTER_VALIDATE_BOOLEAN);
        if (! $includeInactive) {
            if (isset($filters['active']) && $filters['active'] !== '') {
                $query->where('active', filter_var($filters['active'], FILTER_VALIDATE_BOOLEAN));
            } else {
                $query->where('active', true);
            }
        }

        if (array_key_exists('is_internal_use', $filters) && $filters['is_internal_use'] !== null && $filters['is_internal_use'] !== '') {
            $parsedInternal = filter_var($filters['is_internal_use'], FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
            if ($parsedInternal !== null) {
                $query->where('is_internal_use', $parsedInternal);
            }
        }

        if (! empty($filters['stock_status'])) {
            $status = strtolower((string) $filters['stock_status']);
            if ($status === 'zerado') {
                $query->where('current_stock', '<=', 0);
            } elseif ($status === 'baixo') {
                $query->where('current_stock', '>', 0)
                    ->whereColumn('current_stock', '<=', 'min_stock');
            } elseif ($status === 'critico') {
                $query->whereColumn('current_stock', '<=', 'min_stock');
            } elseif ($status === 'normal') {
                $query->whereColumn('current_stock', '>', 'min_stock');
            }
        }

        if (! empty($filters['q'])) {
            $term = SqlSanitizer::likePattern((string) $filters['q']);
            $query->where(function (Builder $sub) use ($term): void {
                $sub->whereRaw("LOWER(name) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereRaw("LOWER(COALESCE(description, '')) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereRaw("LOWER(unit) LIKE ? ESCAPE '!'", [$term]);
            });
        }

        return $query->orderBy('name');
    }

    public function findForUpdate(string $id): Medication
    {
        /** @var Medication $medication */
        $medication = $this->newQuery()->where('id', $id)->lockForUpdate()->firstOrFail();

        return $medication;
    }

    public function summaryMetrics(?bool $isInternalUse = null): array
    {
        $query = $this->newQuery()->where('active', true);

        if ($isInternalUse !== null) {
            $query->where('is_internal_use', $isInternalUse);
        }

        if ($query->getConnection()->getDriverName() === 'pgsql') {
            $row = $query
                ->selectRaw('COUNT(*) as total_medications')
                ->selectRaw('COUNT(*) FILTER (WHERE NOT is_internal_use) as sale_items_count')
                ->selectRaw('COUNT(*) FILTER (WHERE is_internal_use) as internal_use_items_count')
                ->selectRaw('COUNT(*) FILTER (WHERE current_stock <= 0) as zero_stock_count')
                ->selectRaw('COUNT(*) FILTER (WHERE current_stock > 0 AND current_stock <= min_stock) as low_stock_count')
                ->selectRaw('COALESCE(SUM(current_stock * unit_price), 0) as total_stock_value')
                ->selectRaw('COALESCE(SUM(current_stock * unit_price) FILTER (WHERE NOT is_internal_use), 0) as sale_stock_value')
                ->selectRaw('COALESCE(SUM(current_stock * unit_price) FILTER (WHERE is_internal_use), 0) as internal_use_stock_value')
                ->first();
        } else {
            $row = $query
                ->selectRaw('COUNT(*) as total_medications')
                ->selectRaw('SUM(CASE WHEN NOT is_internal_use THEN 1 ELSE 0 END) as sale_items_count')
                ->selectRaw('SUM(CASE WHEN is_internal_use THEN 1 ELSE 0 END) as internal_use_items_count')
                ->selectRaw('SUM(CASE WHEN current_stock <= 0 THEN 1 ELSE 0 END) as zero_stock_count')
                ->selectRaw('SUM(CASE WHEN current_stock > 0 AND current_stock <= min_stock THEN 1 ELSE 0 END) as low_stock_count')
                ->selectRaw('COALESCE(SUM(current_stock * unit_price), 0) as total_stock_value')
                ->selectRaw('COALESCE(SUM(CASE WHEN NOT is_internal_use THEN current_stock * unit_price ELSE 0 END), 0) as sale_stock_value')
                ->selectRaw('COALESCE(SUM(CASE WHEN is_internal_use THEN current_stock * unit_price ELSE 0 END), 0) as internal_use_stock_value')
                ->first();
        }

        $zero = (int) ($row?->zero_stock_count ?? 0);
        $low = (int) ($row?->low_stock_count ?? 0);

        return [
            'total_medications' => (int) ($row?->total_medications ?? 0),
            'sale_items_count' => (int) ($row?->sale_items_count ?? 0),
            'internal_use_items_count' => (int) ($row?->internal_use_items_count ?? 0),
            'low_stock_count' => $low,
            'zero_stock_count' => $zero,
            'critical_stock_count' => $low + $zero,
            'total_stock_value' => round((float) ($row?->total_stock_value ?? 0), 2),
            'sale_stock_value' => round((float) ($row?->sale_stock_value ?? 0), 2),
            'internal_use_stock_value' => round((float) ($row?->internal_use_stock_value ?? 0), 2),
        ];
    }
}
