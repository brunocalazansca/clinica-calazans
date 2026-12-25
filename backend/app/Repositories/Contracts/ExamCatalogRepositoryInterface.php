<?php

namespace App\Repositories\Contracts;

use App\Models\ExamCatalog;

/**
 * @extends BaseRepositoryInterface<ExamCatalog>
 */
interface ExamCatalogRepositoryInterface extends BaseRepositoryInterface
{
    public function findActiveOrFail(string $id): ExamCatalog;
}
