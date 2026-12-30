<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\SecurityAuditLog;
use App\Models\TimeEntry;
use App\Models\User;
use App\Repositories\Contracts\EmployeeDayOffRepositoryInterface;
use App\Repositories\Contracts\EmployeeRepositoryInterface;
use App\Repositories\Contracts\TimeEntryRepositoryInterface;
use App\Support\DomainCache;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class TimeTrackingService
{
    public const PUNCH_SEQUENCE = ['clock_in', 'lunch_out', 'lunch_in', 'clock_out'];

    public function __construct(
        private readonly TimeEntryRepositoryInterface $timeEntries,
        private readonly EmployeeRepositoryInterface $employees,
        private readonly EmployeeDayOffRepositoryInterface $daysOff,
        private readonly DomainCache $cache,
        private readonly SecurityAuditService $securityAudit,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, TimeEntry>
     */
    public function list(User $user, array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        if (! $user->hasRole('admin')) {
            $employee = $this->employees->findByUserId($user->id);

            if (! empty($filters['employee_id']) && ($employee === null || $filters['employee_id'] !== $employee->id)) {
                throw new AuthorizationException('Você só pode consultar o seu próprio histórico de ponto.');
            }

            $filters['employee_id'] = $employee?->id ?? '00000000-0000-0000-0000-000000000000';
        }

        return $this->timeEntries->paginate($filters, $perPage);
    }

    /**
     * Replaces legacy RPC `punch_clock`.
     */
    public function punch(User $user, string $kind): TimeEntry
    {
        $employee = $this->employees->findActiveByUserId($user->id);
        if (! $employee) {
            throw ValidationException::withMessages([
                'employee_id' => ['Funcionário ativo não encontrado para este usuário.'],
            ]);
        }

        $now = now(config('app.timezone'));
        $today = $now->toDateString();
        $time = $now->format('H:i:s');

        return DB::transaction(function () use ($employee, $today, $time, $kind): TimeEntry {
            $entry = $this->timeEntries->findForEmployeeOnDate($employee->id, $today);

            if (! $entry) {
                $entry = $this->timeEntries->create([
                    'employee_id' => $employee->id,
                    'entry_date' => $today,
                    'overtime_minutes' => 0,
                ]);
            }

            $index = array_search($kind, self::PUNCH_SEQUENCE, true);
            $previousKind = $index > 0 ? self::PUNCH_SEQUENCE[$index - 1] : null;

            if ($entry->{$kind} !== null || ($previousKind !== null && $entry->{$previousKind} === null)) {
                throw ValidationException::withMessages([
                    'kind' => ['Respeite a sequência das marcações de ponto.'],
                ]);
            }

            $lunchOut = $kind === 'lunch_out' ? $time : $entry->lunch_out;
            $clockOut = $kind === 'clock_out' ? $time : $entry->clock_out;

            return $this->timeEntries->update($entry, [
                $kind => $time,
                'overtime_minutes' => $this->calculateOvertimeMinutes($employee, $lunchOut, $clockOut),
            ])->load('employee');
        });
    }

    /**
     * Replaces legacy RPC `clinic_adjust_clock` (admin only, justification required).
     *
     * @param  array<string, mixed>  $data
     */
    public function adjust(User $admin, array $data): TimeEntry
    {
        if (! $admin->hasRole('admin')) {
            throw new AuthorizationException('Somente o gerente pode ajustar o ponto.');
        }

        $employee = $this->employees->findOrFail((string) $data['employee_id']);
        $date = (string) $data['entry_date'];
        $lunchOut = $data['lunch_out'] ?? null;
        $clockOut = $data['clock_out'] ?? null;

        $overtime = $this->calculateOvertimeMinutes(
            $employee,
            is_string($lunchOut) ? $lunchOut : null,
            is_string($clockOut) ? $clockOut : null,
        );

        $existing = $this->timeEntries->findForEmployeeOnDate($employee->id, $date);

        $payload = [
            'clock_in' => $data['clock_in'] ?? null,
            'lunch_out' => $lunchOut,
            'lunch_in' => $data['lunch_in'] ?? null,
            'clock_out' => $clockOut,
            'overtime_minutes' => $overtime,
            'notes' => trim((string) $data['notes']),
        ];

        $saved = $existing
            ? $this->timeEntries->update($existing, $payload)->load('employee')
            : $this->timeEntries->create(array_merge($payload, [
                'employee_id' => $employee->id,
                'entry_date' => $date,
            ]))->load('employee');

        $this->securityAudit->record(
            eventType: SecurityAuditService::EVENT_TIME_ENTRY_ADJUSTED,
            severity: SecurityAuditLog::SEVERITY_WARNING,
            metadata: [
                'time_entry_id' => $saved->id,
                'employee_id' => $employee->id,
                'entry_date' => $date,
                'overtime_minutes' => $overtime,
            ],
            actor: $admin,
        );

        return $saved;
    }

    /**
     * Overtime rule:
     * - Base workday is 8h.
     * - Completely ignores `clock_in`.
     * - Sums ONLY positive excess minutes after `expected_lunch_out` (on lunch departure)
     *   plus positive excess minutes after `expected_clock_out` (on final departure).
     */
    public function calculateOvertimeMinutes(
        Employee $employee,
        ?string $lunchOut,
        ?string $clockOut,
    ): int {
        $lunchExcess = 0;
        if ($lunchOut !== null && $lunchOut !== '') {
            $lunchExcess = max(
                0,
                $this->toMinutes($lunchOut) - $this->toMinutes($employee->expected_lunch_out ?: '12:00'),
            );
        }

        $endExcess = 0;
        if ($clockOut !== null && $clockOut !== '') {
            $endExcess = max(
                0,
                $this->toMinutes($clockOut) - $this->toMinutes($employee->expected_clock_out ?: '18:00'),
            );
        }

        return $lunchExcess + $endExcess;
    }

    public function balanceMinutes(string $employeeId, ?string $ignoreDayOffId = null): int
    {
        $earned = $this->timeEntries->sumOvertimeMinutes($employeeId);
        $deductedHours = $this->daysOff->sumApprovedHoursDeducted($employeeId, $ignoreDayOffId);

        return $earned - ($deductedHours * 60);
    }

    /**
     * Batch-computes overtime balances in 2 GROUP BY queries (instead of 1 + 2N),
     * cached per user/role until time entries, days off, or employees change.
     *
     * @return array<int, array{employee_id: string, full_name: string, minutes: int, formatted: string}>
     */
    public function balancesForUser(User $user): array
    {
        return $this->cache->remember(
            [DomainCache::DOMAIN_TIME_TRACKING, DomainCache::DOMAIN_DAYS_OFF, DomainCache::DOMAIN_EMPLOYEES],
            'time_tracking.balances',
            ['rbac' => DomainCache::userScope($user)],
            function () use ($user): array {
                $employees = $user->hasRole('admin')
                    ? $this->employees->all()
                    : collect([$this->employees->findByUserId($user->id)])->filter();

                $employeeIds = $employees->pluck('id')->map(fn ($id): string => (string) $id)->values()->all();
                if ($employeeIds === []) {
                    return [];
                }

                $earnedByEmployee = $this->timeEntries->sumOvertimeMinutesByEmployee($employeeIds);
                $deductedHoursByEmployee = $this->daysOff->sumApprovedHoursDeductedByEmployee($employeeIds);

                return $employees->map(function (Employee $employee) use ($earnedByEmployee, $deductedHoursByEmployee): array {
                    $earned = $earnedByEmployee[$employee->id] ?? 0;
                    $deductedHours = $deductedHoursByEmployee[$employee->id] ?? 0;
                    $minutes = $earned - ($deductedHours * 60);
                    $sign = $minutes < 0 ? '-' : '';
                    $abs = abs($minutes);

                    return [
                        'employee_id' => $employee->id,
                        'full_name' => $employee->full_name,
                        'minutes' => $minutes,
                        'formatted' => sprintf('%s%dh %02dmin', $sign, intdiv($abs, 60), $abs % 60),
                    ];
                })->values()->all();
            },
        );
    }

    private function toMinutes(string $time): int
    {
        [$h, $m] = array_pad(explode(':', $time), 2, '0');

        return ((int) $h * 60) + (int) $m;
    }
}
