<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\User;
use App\Repositories\Contracts\EmployeeRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class EmployeeService
{
    public function __construct(
        private readonly EmployeeRepositoryInterface $employees,
        private readonly UserOnboardingService $onboarding,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, Employee>
     */
    public function list(User $user, array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        if (! $user->isStaff()) {
            $filters['user_id'] = $user->id;
        }

        return $this->employees->paginate($filters, $perPage);
    }

    public function find(string $id): Employee
    {
        return $this->employees->findOrFail($id)->load('user.roles');
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(array $data): Employee
    {
        return DB::transaction(function () use ($data): Employee {
            $role = isset($data['role']) && trim((string) $data['role']) !== ''
                ? trim((string) $data['role'])
                : 'recepcao';
            unset($data['role']);

            $activationUrl = null;
            $activationExpiresAt = null;

            if (empty($data['user_id']) && ! empty($data['email'])) {
                $invite = $this->onboarding->preRegisterProfessional(
                    name: (string) $data['full_name'],
                    email: (string) $data['email'],
                    role: $role,
                    cpf: isset($data['cpf']) ? (string) $data['cpf'] : null,
                );
                $data['user_id'] = $invite['user']->id;
                $activationUrl = $invite['activation_url'];
                $activationExpiresAt = $invite['expires_at'];
            }

            $payload = array_merge([
                'job_title' => 'Recepcionista',
                'department' => 'Recepção',
                'daily_hours_target' => 8,
                'expected_lunch_out' => '12:00',
                'expected_clock_out' => '18:00',
                'active' => true,
            ], $data);

            $employee = $this->employees->create($payload)->load('user.roles');

            if ($activationUrl !== null) {
                $employee->setAttribute('activation_url', $activationUrl);
                $employee->setAttribute('activation_expires_at', $activationExpiresAt);
            }

            return $employee;
        });
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(string $id, array $data): Employee
    {
        $employee = $this->employees->findOrFail($id);

        return $this->employees->update($employee, $data);
    }

    public function delete(string $id): bool
    {
        $employee = $this->employees->findOrFail($id);

        return $this->employees->delete($employee);
    }
}
