<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\EmployeeDayOff;
use App\Models\User;
use App\Repositories\Contracts\DoctorScheduleRepositoryInterface;
use App\Repositories\Contracts\EmployeeDayOffRepositoryInterface;
use App\Repositories\Contracts\EmployeeRepositoryInterface;
use App\Support\DomainCache;
use Carbon\Carbon;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class DayOffService
{
    public const DAY_OFF_OVERTIME_MINUTES = 480; // 8 hours

    public function __construct(
        private readonly EmployeeDayOffRepositoryInterface $daysOff,
        private readonly EmployeeRepositoryInterface $employees,
        private readonly DoctorScheduleRepositoryInterface $schedules,
        private readonly TimeTrackingService $timeTracking,
        private readonly DomainCache $cache,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, EmployeeDayOff>
     */
    public function list(User $user, array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        if (! $user->hasRole('admin')) {
            $employee = $this->employees->findByUserId($user->id);

            if (! empty($filters['employee_id']) && ($employee === null || $filters['employee_id'] !== $employee->id)) {
                throw new AuthorizationException('Você só pode consultar as suas próprias folgas.');
            }

            $filters['employee_id'] = $employee?->id ?? '00000000-0000-0000-0000-000000000000';
        }

        return $this->daysOff->paginate($filters, $perPage);
    }

    /**
     * @return array{day: string, ultrasound: bool, remaining: int, available: bool}
     */
    public function coverageForDate(string $date): array
    {
        $carbon = Carbon::parse($date, config('app.timezone'));
        $day = $carbon->toDateString();
        $ultrasound = $this->schedules->hasActiveUltrasoundOnDate($day, $carbon->dayOfWeek);
        $activeReceptionists = $this->employees->countActiveReceptionists();
        $approvedOff = $this->daysOff->countApprovedReceptionistsOffOnDate($day);
        $remaining = max(0, $activeReceptionists - $approvedOff);

        return [
            'day' => $day,
            'ultrasound' => $ultrasound,
            'remaining' => $remaining,
            'available' => ! $ultrasound || $remaining > 1,
        ];
    }

    /**
     * Batch-computes coverage for every day in a month using 3 SQL queries total (instead of ~93),
     * cached until schedules, employees, or days off change.
     *
     * @return array<int, array{day: string, ultrasound: bool, remaining: int, available: bool}>
     */
    public function monthlyCalendar(string $month): array
    {
        return $this->cache->remember(
            [DomainCache::DOMAIN_DAYS_OFF, DomainCache::DOMAIN_SCHEDULES, DomainCache::DOMAIN_EMPLOYEES],
            'days_off.monthly_calendar',
            ['month' => $month],
            function () use ($month): array {
                $start = Carbon::parse($month.'-01', config('app.timezone'));
                $end = $start->copy()->endOfMonth();

                return $this->coverageForRange($start, $end);
            },
        );
    }

    /**
     * Finds the next ultrasound day within `$maxDays` using 2–3 SQL queries total (instead of up to 183).
     *
     * @return array{day: string, ultrasound: bool, remaining: int, available: bool}|null
     */
    public function findNextUltrasoundCoverage(
        Carbon $from,
        int $maxDays = 60,
        ?int $activeReceptionists = null,
    ): ?array {
        $start = $from->copy()->startOfDay();
        $end = $start->copy()->addDays($maxDays);

        foreach ($this->coverageForRange($start, $end, $activeReceptionists) as $coverage) {
            if ($coverage['ultrasound']) {
                return $coverage;
            }
        }

        return null;
    }

    /**
     * @return array<int, array{day: string, ultrasound: bool, remaining: int, available: bool}>
     */
    private function coverageForRange(Carbon $start, Carbon $end, ?int $activeReceptionists = null): array
    {
        $startStr = $start->toDateString();
        $endStr = $end->toDateString();

        $ultrasoundSchedules = $this->schedules->getActiveUltrasoundSchedulesInRange($startStr, $endStr);
        $activeReceptionists ??= $this->employees->countActiveReceptionists();
        $approvedOffByDate = $this->daysOff->countApprovedReceptionistsOffByDateRange($startStr, $endStr);

        $recurringWeekdays = [];
        $specificDates = [];

        foreach ($ultrasoundSchedules as $schedule) {
            if ($schedule->specific_date !== null) {
                $specificDates[$schedule->specific_date->toDateString()] = true;
            } elseif ($schedule->day_of_week !== null) {
                $recurringWeekdays[(int) $schedule->day_of_week] = true;
            }
        }

        $calendar = [];
        $cursor = $start->copy();

        while ($cursor->lte($end)) {
            $day = $cursor->toDateString();
            $ultrasound = isset($specificDates[$day]) || isset($recurringWeekdays[$cursor->dayOfWeek]);
            $approvedOff = $approvedOffByDate[$day] ?? 0;
            $remaining = max(0, $activeReceptionists - $approvedOff);

            $calendar[] = [
                'day' => $day,
                'ultrasound' => $ultrasound,
                'remaining' => $remaining,
                'available' => ! $ultrasound || $remaining > 1,
            ];

            $cursor->addDay();
        }

        return $calendar;
    }

    /**
     * Schedules a day off (enforcing ultrasound coverage rule & overtime deduction check).
     *
     * @param  array<string, mixed>  $data
     */
    public function schedule(User $user, array $data): EmployeeDayOff
    {
        $isAdmin = $user->hasRole('admin');
        $employee = $isAdmin
            ? $this->employees->findOrFail((string) $data['employee_id'])
            : $this->employees->findByUserId($user->id);

        if (! $isAdmin && ! empty($data['employee_id']) && ($employee === null || $data['employee_id'] !== $employee->id)) {
            throw new AuthorizationException('Você só pode solicitar folga para o seu próprio cadastro.');
        }

        if (! $employee) {
            throw ValidationException::withMessages([
                'employee_id' => ['Funcionário não encontrado para este usuário.'],
            ]);
        }

        $offDate = (string) $data['off_date'];
        $deduct = (bool) ($data['deduct_from_overtime'] ?? false);
        $requestedStatus = $isAdmin ? (string) ($data['status'] ?? 'Pendente') : 'Pendente';

        return DB::transaction(function () use ($user, $employee, $offDate, $deduct, $requestedStatus, $data): EmployeeDayOff {
            if ($this->daysOff->existsForEmployeeOnDate($employee->id, $offDate)) {
                throw ValidationException::withMessages([
                    'off_date' => ['Já existe uma folga registrada para este funcionário nesta data.'],
                ]);
            }

            // Always validate ultrasound coverage when scheduling or approving so invalid dates fail with 422.
            if ($requestedStatus !== 'Recusado') {
                $this->assertUltrasoundCoverage($employee, $offDate);
            }

            $hoursDeducted = 0;
            if ($deduct && $requestedStatus !== 'Recusado') {
                $this->assertSufficientOvertimeBalance($employee->id);
                if ($requestedStatus === 'Aprovado') {
                    $hoursDeducted = 8;
                }
            }

            return $this->daysOff->create([
                'employee_id' => $employee->id,
                'off_date' => $offDate,
                'deduct_from_overtime' => $deduct,
                'hours_deducted' => $hoursDeducted,
                'status' => $requestedStatus,
                'approved_by' => $requestedStatus === 'Aprovado' ? $user->id : null,
                'notes' => $data['notes'] ?? null,
            ])->load(['employee', 'approver']);
        });
    }

    /**
     * Approves or rejects a scheduled day off (admin only).
     */
    public function decide(User $admin, string $id, string $status, ?string $notes = null): EmployeeDayOff
    {
        if (! $admin->hasRole('admin')) {
            throw new AuthorizationException('Somente o gerente pode aprovar ou recusar folgas.');
        }

        return DB::transaction(function () use ($admin, $id, $status, $notes): EmployeeDayOff {
            $dayOff = $this->daysOff->findOrFail($id)->load('employee');
            $employee = $dayOff->employee;
            $offDate = $dayOff->off_date->toDateString();

            $hoursDeducted = 0;
            $approvedBy = null;

            if ($status === 'Aprovado') {
                $this->assertUltrasoundCoverage($employee, $offDate, $dayOff->id);

                if ($dayOff->deduct_from_overtime) {
                    $this->assertSufficientOvertimeBalance($employee->id, $dayOff->id);
                    $hoursDeducted = 8;
                }

                $approvedBy = $admin->id;
            }

            return $this->daysOff->update($dayOff, [
                'status' => $status,
                'hours_deducted' => $hoursDeducted,
                'approved_by' => $approvedBy,
                'notes' => $notes ?? $dayOff->notes,
            ])->load(['employee', 'approver']);
        });
    }

    public function delete(string $id): bool
    {
        $dayOff = $this->daysOff->findOrFail($id);

        return $this->daysOff->delete($dayOff);
    }

    /**
     * Ultrasound coverage rule:
     * If there is an active schedule with `has_ultrasound = true` on `off_date`,
     * at least 1 active receptionist must remain working. Otherwise throw 422.
     */
    private function assertUltrasoundCoverage(
        Employee $employee,
        string $offDate,
        ?string $ignoreDayOffId = null,
    ): void {
        if (! $employee->active || $employee->department !== 'Recepção') {
            return;
        }

        $carbon = Carbon::parse($offDate, config('app.timezone'));
        $hasUltrasound = $this->schedules->hasActiveUltrasoundOnDate($carbon->toDateString(), $carbon->dayOfWeek);

        if (! $hasUltrasound) {
            return;
        }

        $totalActiveReceptionists = $this->employees->countActiveReceptionists();
        $otherApprovedOff = $this->daysOff->countApprovedReceptionistsOffOnDate(
            $carbon->toDateString(),
            $employee->id,
            $ignoreDayOffId,
        );

        $remainingWorking = $totalActiveReceptionists - $otherApprovedOff - 1;

        if ($remainingWorking < 1) {
            throw ValidationException::withMessages([
                'off_date' => [
                    'Folga bloqueada: há atendimento de ultrassom nesta data e pelo menos uma funcionária ativa da recepção deve permanecer trabalhando.',
                ],
            ]);
        }
    }

    private function assertSufficientOvertimeBalance(string $employeeId, ?string $ignoreDayOffId = null): void
    {
        $balance = $this->timeTracking->balanceMinutes($employeeId, $ignoreDayOffId);

        if ($balance < self::DAY_OFF_OVERTIME_MINUTES) {
            throw ValidationException::withMessages([
                'deduct_from_overtime' => [
                    'Saldo insuficiente no banco de horas para abater 8h (480 minutos) de folga.',
                ],
            ]);
        }
    }
}
