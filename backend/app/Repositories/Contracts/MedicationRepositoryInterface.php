<?php

namespace App\Repositories\Contracts;

use App\Models\Medication;

/**
 * @extends BaseRepositoryInterface<Medication>
 */
interface MedicationRepositoryInterface extends BaseRepositoryInterface
{
    public function findForUpdate(string $id): Medication;

    /**
     * @return array{
     *     total_medications: int,
     *     sale_items_count: int,
     *     internal_use_items_count: int,
     *     low_stock_count: int,
     *     zero_stock_count: int,
     *     critical_stock_count: int,
     *     total_stock_value: float,
     *     sale_stock_value: float,
     *     internal_use_stock_value: float
     * }
     */
    public function summaryMetrics(?bool $isInternalUse = null): array;
}
