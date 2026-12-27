<?php

namespace App\Services;

use App\Models\Patient;
use App\Models\User;
use App\Repositories\Contracts\PatientRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;

class PatientService
{
    public function __construct(
        private readonly PatientRepositoryInterface $patients,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, Patient>
     */
    public function list(User $user, array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        if (! $user->isStaff() && ! $user->hasRole('medico')) {
            $filters['user_id'] = $user->id;
        }

        return $this->patients->paginate($filters, $perPage);
    }

    public function find(string $id): Patient
    {
        return $this->patients->findOrFail($id);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(array $data): Patient
    {
        return $this->patients->create($data);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(string $id, array $data): Patient
    {
        $patient = $this->patients->findOrFail($id);

        return $this->patients->update($patient, $data);
    }

    public function delete(string $id): bool
    {
        $patient = $this->patients->findOrFail($id);

        return $this->patients->delete($patient);
    }
}
