<?php

namespace App\Services;

use App\Models\Doctor;
use App\Models\User;
use App\Repositories\Contracts\DoctorRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class DoctorService
{
    public function __construct(
        private readonly DoctorRepositoryInterface $doctors,
        private readonly UserOnboardingService $onboarding,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, Doctor>
     */
    public function list(User $user, array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        if ($user->hasRole('paciente') && ! $user->isStaff()) {
            $filters['active'] = true;
        } elseif ($user->hasRole('medico') && ! $user->isStaff()) {
            $filters['user_id'] = $user->id;
        }

        return $this->doctors->paginate($filters, $perPage);
    }

    public function find(string $id): Doctor
    {
        return $this->doctors->findOrFail($id)->load('user.roles');
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(array $data): Doctor
    {
        return DB::transaction(function () use ($data): Doctor {
            $email = isset($data['email']) && trim((string) $data['email']) !== ''
                ? trim((string) $data['email'])
                : null;
            $cpf = isset($data['cpf']) ? trim((string) $data['cpf']) : '';
            $phone = isset($data['phone']) ? trim((string) $data['phone']) : '';
            $quickPin = isset($data['quick_pin']) ? trim((string) $data['quick_pin']) : '';
            $password = isset($data['password']) && trim((string) $data['password']) !== ''
                ? (string) $data['password']
                : '';
            $role = isset($data['role']) && trim((string) $data['role']) !== ''
                ? trim((string) $data['role'])
                : 'medico';

            unset(
                $data['email'],
                $data['cpf'],
                $data['phone'],
                $data['quick_pin'],
                $data['password'],
                $data['password_confirmation'],
                $data['role'],
            );

            if (empty($data['user_id']) && $email !== null) {
                $user = $this->onboarding->registerProfessional(
                    name: (string) $data['full_name'],
                    email: $email,
                    role: $role,
                    cpf: $cpf,
                    phone: $phone,
                    quickPin: $quickPin,
                    password: $password,
                );
                $data['user_id'] = $user->id;
            }

            return $this->doctors->create($data)->load('user.roles');
        });
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(string $id, array $data): Doctor
    {
        $doctor = $this->doctors->findOrFail($id);

        return $this->doctors->update($doctor, $data);
    }

    public function delete(string $id): bool
    {
        $doctor = $this->doctors->findOrFail($id);

        return $this->doctors->delete($doctor);
    }
}
