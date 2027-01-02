<?php

namespace App\Repositories;

use App\Models\Doctor;
use App\Repositories\Contracts\DoctorRepositoryInterface;
use App\Support\SqlSanitizer;
use Illuminate\Database\Eloquent\Builder;

/**
 * @extends EloquentBaseRepository<Doctor>
 */
class DoctorRepository extends EloquentBaseRepository implements DoctorRepositoryInterface
{
    public function __construct(Doctor $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with(['user:id,name,email,cpf,phone,active,onboarding_completed_at', 'user.roles:id,name']);

        if (! empty($filters['q'])) {
            $term = SqlSanitizer::likePattern((string) $filters['q']);
            $query->where(function (Builder $q) use ($term): void {
                $q->whereRaw("LOWER(full_name) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereRaw("LOWER(specialty) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereRaw("LOWER(crm) LIKE ? ESCAPE '!'", [$term]);
            });
        }

        if (isset($filters['active']) && $filters['active'] !== '') {
            $query->where('active', filter_var($filters['active'], FILTER_VALIDATE_BOOLEAN));
        }

        if (! empty($filters['user_id'])) {
            $query->where('user_id', $filters['user_id']);
        }

        return $query->orderBy('full_name');
    }

    public function findByUserId(int $userId): ?Doctor
    {
        return $this->newQuery()->where('user_id', $userId)->first();
    }
}
