<?php

namespace App\Services;

use App\Models\Employee;
use App\Models\EmployeeDayOff;
use App\Models\User;
use App\Repositories\Contracts\DoctorScheduleRepositoryInterface;
use App\Repositories\Contracts\EmployeeDayOffRepositoryInterface;
use App\Repositories\Contracts\EmployeeRepositoryInterface;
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
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, EmployeeDayOff>
     */
    public function list(User $user, array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        if (! $user->hasRole('admin')) {
            $employee = $this->employees->findByUserId($user->id);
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
        $activeReceptionists = $this->employees->getActiveReceptionists()->count();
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
     * @return array<int, array{day: string, ultrasound: bool, remaining: int, available: bool}>
     */
    public function monthlyCalendar(string $month): array
    {
        $start = Carbon::parse($month.'-01', config('app.timezone'));
        $daysInMonth = $start->daysInMonth;
        $calendar = [];

        for ($dayNumber = 1; $dayNumber <= $daysInMonth; $dayNumber++) {
            $date = $start->copy()->day($dayNumber)->toDateString();
            $calendar[] = $this->coverageForDate($date);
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

        if (! $employee) {
            throw ValidationException::withMessages([
                'employee_id' => ['Funcionário não encontrado para este usuário.'],
            ]);
        }

        if (! $isAdmin && isset($data['employee_id']) && $data['employee_id'] !== $employee->id) {
            throw new AuthorizationException('Você só pode solicitar folga para o seu próprio cadastro.');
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

        $totalActiveReceptionists = $this->employees->getActiveReceptionists()->count();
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
