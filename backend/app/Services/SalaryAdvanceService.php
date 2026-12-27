<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\SalaryAdvance;
use App\Models\User;
use App\Repositories\Contracts\EmployeeRepositoryInterface;
use App\Repositories\Contracts\SalaryAdvanceRepositoryInterface;
use App\Support\DomainCache;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Validation\ValidationException;

class SalaryAdvanceService
{
    public function __construct(
        private readonly SalaryAdvanceRepositoryInterface $advances,
        private readonly EmployeeRepositoryInterface $employees,
        private readonly DomainCache $cache,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, SalaryAdvance>
     */
    public function list(User $user, array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        if (! $user->hasRole('admin')) {
            $employee = $this->employees->findByUserId($user->id);

            if (! empty($filters['employee_id']) && ($employee === null || $filters['employee_id'] !== $employee->id)) {
                throw new AuthorizationException('Você só pode consultar os seus próprios vales.');
            }

            $filters['employee_id'] = $employee?->id ?? '00000000-0000-0000-0000-000000000000';
        }

        return $this->advances->paginate($filters, $perPage);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function request(User $user, array $data): SalaryAdvance
    {
        $isAdmin = $user->hasRole('admin');
        $employee = $isAdmin
            ? $this->employees->findOrFail((string) $data['employee_id'])
            : $this->employees->findByUserId($user->id);

        if (! $isAdmin && ! empty($data['employee_id']) && ($employee === null || $data['employee_id'] !== $employee->id)) {
            throw new AuthorizationException('Você só pode solicitar vale para o seu próprio cadastro.');
        }

        if (! $employee) {
            throw ValidationException::withMessages([
                'employee_id' => ['Funcionário não encontrado para este usuário.'],
            ]);
        }

        $status = $isAdmin ? (string) ($data['status'] ?? 'Pendente') : 'Pendente';
        $isDecided = in_array($status, ['Aprovado', 'Recusado', 'Descontado na Folha'], true);

        return $this->advances->create([
            'employee_id' => $employee->id,
            'amount' => round((float) $data['amount'], 2),
            'request_date' => $data['request_date'] ?? now(config('app.timezone'))->toDateString(),
            'reason' => $data['reason'] ?? null,
            'status' => $status,
            'approved_by' => $isDecided ? $user->id : null,
            'approved_at' => $isDecided ? now() : null,
        ])->load(['employee', 'approver']);
    }

    public function decide(User $admin, string $id, string $status): SalaryAdvance
    {
        if (! $admin->hasRole('admin')) {
            throw new AuthorizationException('Somente o gerente pode aprovar ou recusar vales.');
        }

        $advance = $this->advances->findOrFail($id);

        return $this->advances->update($advance, [
            'status' => $status,
            'approved_by' => $admin->id,
            'approved_at' => now(),
        ])->load(['employee', 'approver']);
    }

    public function delete(string $id): bool
    {
        $advance = $this->advances->findOrFail($id);

        return $this->advances->delete($advance);
    }

    /**
     * Monthly summary per employee comparing advances against `base_salary`.
     *
     * @return array<string, mixed>
     */
    public function monthlySummary(User $user, string $month): array
    {
        return $this->cache->remember(
            [DomainCache::DOMAIN_SALARY_ADVANCES, DomainCache::DOMAIN_EMPLOYEES],
            'salary_advances.monthly_summary',
            [
                'month' => $month,
                'rbac' => DomainCache::userScope($user),
            ],
            function () use ($user, $month): array {
                $isAdmin = $user->hasRole('admin');
                $ownEmployee = $isAdmin ? null : $this->employees->findByUserId($user->id);

                $employees = $isAdmin
                    ? $this->employees->all()
                    : collect([$ownEmployee])->filter();

                $advances = $this->advances->getForMonth($month, $isAdmin ? null : ($ownEmployee?->id ?? '00000000-0000-0000-0000-000000000000'));

                $totalsByStatus = [];
                foreach (SalaryAdvance::STATUSES as $status) {
                    $totalsByStatus[$status] = round((float) $advances->where('status', $status)->sum('amount'), 2);
                }

                $perEmployee = $employees->map(function (Employee $employee) use ($advances): array {
                    $empAdvances = $advances->where('employee_id', $employee->id);
                    $paid = round(
                        (float) $empAdvances->whereIn('status', ['Aprovado', 'Descontado na Folha'])->sum('amount'),
                        2,
                    );
                    $pending = round((float) $empAdvances->where('status', 'Pendente')->sum('amount'), 2);
                    $baseSalary = (float) $employee->base_salary;

                    return [
                        'employee_id' => $employee->id,
                        'full_name' => $employee->full_name,
                        'base_salary' => $baseSalary,
                        'total_approved_and_deducted' => $paid,
                        'total_pending' => $pending,
                        'remaining_salary' => round(max(0, $baseSalary - $paid), 2),
                        'percentage_of_salary' => $baseSalary > 0 ? round(($paid / $baseSalary) * 100, 2) : 0.0,
                    ];
                })->values()->all();

                return [
                    'month' => $month,
                    'totals_by_status' => $totalsByStatus,
                    'total_month' => round((float) $advances->sum('amount'), 2),
                    'employees' => $perEmployee,
                ];
            },
        );
    }
}
