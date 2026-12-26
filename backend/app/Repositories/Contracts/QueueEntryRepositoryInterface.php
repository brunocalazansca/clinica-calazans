<?php

namespace App\Repositories\Contracts;

use App\Models\QueueEntry;

/**
 * @extends BaseRepositoryInterface<QueueEntry>
 */
interface QueueEntryRepositoryInterface extends BaseRepositoryInterface
{
    public function findNextWaiting(?string $doctorId = null, ?string $date = null): ?QueueEntry;
}
