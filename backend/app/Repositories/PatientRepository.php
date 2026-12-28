<?php

namespace App\Repositories;

use App\Models\Patient;
use App\Repositories\Contracts\PatientRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * @extends EloquentBaseRepository<Patient>
 */
class PatientRepository extends EloquentBaseRepository implements PatientRepositoryInterface
{
    public function __construct(Patient $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with('user:id,username');

        if (! empty($filters['q'])) {
            $term = '%'.strtolower((string) $filters['q']).'%';
            $query->where(function (Builder $q) use ($term): void {
                $q->whereRaw('LOWER(full_name) LIKE ?', [$term])
                    ->orWhereRaw('LOWER(cpf) LIKE ?', [$term])
                    ->orWhereRaw("LOWER(COALESCE(email, '')) LIKE ?", [$term])
                    ->orWhereHas('user', fn (Builder $u) => $u->whereRaw("LOWER(COALESCE(username, '')) LIKE ?", [$term]));
            });
        }

        if (! empty($filters['user_id'])) {
            $query->where('user_id', $filters['user_id']);
        }

        return $query->orderBy('full_name');
    }

    public function findByUserId(int $userId): ?Patient
    {
        return $this->newQuery()->where('user_id', $userId)->first();
    }
}
