<?php

namespace App\Repositories;

use App\Models\Patient;
use App\Repositories\Contracts\PatientRepositoryInterface;
use App\Support\SqlSanitizer;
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
            $term = SqlSanitizer::likePattern((string) $filters['q']);
            $query->where(function (Builder $q) use ($term): void {
                $q->whereRaw("LOWER(full_name) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereRaw("LOWER(COALESCE(cpf, '')) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereRaw("LOWER(COALESCE(email, '')) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereHas('user', fn (Builder $u) => $u->whereRaw("LOWER(COALESCE(username, '')) LIKE ? ESCAPE '!'", [$term]));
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
