<?php

namespace App\Repositories\Contracts;

use App\Models\MedicationMovement;

/**
 * @extends BaseRepositoryInterface<MedicationMovement>
 */
interface MedicationMovementRepositoryInterface extends BaseRepositoryInterface
{
    /**
     * @return array{
     *     movements_today_count: int,
     *     monthly_entries_quantity: int,
     *     monthly_entries_value: float,
     *     monthly_exits_quantity: int,
     *     monthly_exits_value: float,
     *     monthly_sale_exits_value: float,
     *     monthly_internal_exits_value: float
     * }
     */
    public function summaryStats(
        string $todayStart,
        string $tomorrowStart,
        string $monthStart,
        string $nextMonthStart,
        ?bool $isInternalUse = null,
    ): array;
}
