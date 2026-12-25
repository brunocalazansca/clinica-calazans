<?php

namespace App\Repositories\Contracts;

use App\Models\CashClosing;

/**
 * @extends BaseRepositoryInterface<CashClosing>
 */
interface CashClosingRepositoryInterface extends BaseRepositoryInterface
{
    public function existsForDate(string $date): bool;

    public function findByDate(string $date): ?CashClosing;
}
