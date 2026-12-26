<?php

namespace App\Repositories\Contracts;

use App\Models\ClinicalVisit;
use Illuminate\Database\Eloquent\Collection;

/**
 * @extends BaseRepositoryInterface<ClinicalVisit>
 */
interface ClinicalVisitRepositoryInterface extends BaseRepositoryInterface
{
    /**
     * @return Collection<int, ClinicalVisit>
     */
    public function forPatient(string $patientId): Collection;
}
