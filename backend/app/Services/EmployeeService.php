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
            $phone = isset($data['phone']) ? trim((string) $data['phone']) : '';
            $quickPin = isset($data['quick_pin']) ? trim((string) $data['quick_pin']) : '';
            $password = isset($data['password']) && trim((string) $data['password']) !== ''
                ? (string) $data['password']
                : '';
            $role = isset($data['role']) && trim((string) $data['role']) !== ''
                ? trim((string) $data['role'])
                : 'recepcao';

            unset(
                $data['phone'],
                $data['quick_pin'],
                $data['password'],
                $data['password_confirmation'],
                $data['role'],
            );

            if (! empty($data['email'])) {
                $data['email'] = strtolower(trim((string) $data['email']));
            }

            if (empty($data['user_id']) && ! empty($data['email'])) {
                $user = $this->onboarding->registerProfessional(
                    name: (string) $data['full_name'],
                    email: (string) $data['email'],
                    role: $role,
                    cpf: (string) ($data['cpf'] ?? ''),
                    phone: $phone,
                    quickPin: $quickPin,
                    password: $password,
                );
                $data['user_id'] = $user->id;
            }

            $payload = array_merge([
                'job_title' => 'Técnico(a) de Laboratório',
                'department' => 'Recepção',
                'daily_hours_target' => 8,
                'expected_lunch_out' => '12:00',
                'expected_clock_out' => '18:00',
                'active' => true,
            ], $data);

            return $this->employees->create($payload)->load('user.roles');
        });
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(string $id, array $data): Employee
    {
        return DB::transaction(function () use ($id, $data): Employee {
            $employee = $this->employees->findOrFail($id)->load('user.roles');

            $email = array_key_exists('email', $data) && $data['email'] !== null && trim((string) $data['email']) !== ''
                ? strtolower(trim((string) $data['email']))
                : null;

            if ($email !== null) {
                $data['email'] = $email;
            }

            $shouldSyncUser = $email !== null
                || array_key_exists('full_name', $data)
                || array_key_exists('cpf', $data);

            if ($shouldSyncUser && ($employee->user !== null || $email !== null)) {
                $syncedUser = $this->onboarding->syncProfessionalUser(
                    currentUser: $employee->user,
                    defaultRole: 'recepcao',
                    email: $email,
                    fullName: isset($data['full_name']) ? (string) $data['full_name'] : $employee->full_name,
                    cpf: array_key_exists('cpf', $data)
                        ? ($data['cpf'] !== null ? (string) $data['cpf'] : null)
                        : $employee->cpf,
                    defaultActive: array_key_exists('active', $data) ? (bool) $data['active'] : (bool) $employee->active,
                );

                if ($syncedUser !== null && empty($employee->user_id) && empty($data['user_id'])) {
                    $data['user_id'] = $syncedUser->id;
                }
            }

            return $this->employees->update($employee, $data)->refresh()->load('user.roles');
        });
    }

    public function delete(string $id): bool
    {
        $employee = $this->employees->findOrFail($id);

        return $this->employees->delete($employee);
    }
}
