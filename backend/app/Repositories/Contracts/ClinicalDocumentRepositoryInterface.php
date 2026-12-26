<?php

namespace App\Repositories\Contracts;

use App\Models\ClinicalDocument;
use Illuminate\Database\Eloquent\Collection;

/**
 * @extends BaseRepositoryInterface<ClinicalDocument>
 */
interface ClinicalDocumentRepositoryInterface extends BaseRepositoryInterface
{
    /**
     * @return Collection<int, ClinicalDocument>
     */
    public function forPatient(string $patientId): Collection;
}
