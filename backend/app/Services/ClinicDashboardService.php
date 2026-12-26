<?php

namespace App\Services;

use App\Models\User;
use App\Repositories\Contracts\AppointmentRepositoryInterface;
use App\Repositories\Contracts\EmployeeRepositoryInterface;
use App\Repositories\Contracts\ExamResultRepositoryInterface;
use App\Repositories\Contracts\FinancialTransactionRepositoryInterface;
use App\Repositories\Contracts\SalaryAdvanceRepositoryInterface;
use App\Repositories\Contracts\TimeEntryRepositoryInterface;
use App\Support\DomainCache;
use Carbon\Carbon;

class ClinicDashboardService
{
    public function __construct(
        private readonly FinancialTransactionRepositoryInterface $transactions,
        private readonly ExamResultRepositoryInterface $examResults,
        private readonly AppointmentRepositoryInterface $appointments,
        private readonly TimeEntryRepositoryInterface $timeEntries,
        private readonly EmployeeRepositoryInterface $employees,
        private readonly SalaryAdvanceRepositoryInterface $advances,
        private readonly DayOffService $dayOffService,
        private readonly TimeTrackingService $timeTrackingService,
        private readonly DomainCache $cache,
    ) {}

    /**
     * Replaces legacy `getClinicData` summary & `clinic_metrics` RPC.
     * Uses SQL-level aggregations, batch ultrasound lookup (3 queries instead of 183),
     * and write-invalidated DomainCache.
     *
     * @return array<string, mixed>
     */
    public function metrics(User $user, ?string $day = null): array
    {
        $target = $day
            ? Carbon::parse($day, config('app.timezone'))
            : now(config('app.timezone'));

        $today = $target->toDateString();

        return $this->cache->remember(
            DomainCache::DOMAIN_DASHBOARD,
            'dashboard.metrics',
            [
                'day' => $today,
                'rbac' => DomainCache::userScope($user),
            ],
            function () use ($user, $target, $today): array {
                $month = $target->format('Y-m');
                $monthStart = $target->copy()->startOfMonth()->subDays(6)->toDateString();
                $monthEnd = $target->copy()->endOfMonth()->toDateString();

                $dailyRevenue = $this->transactions->summarizeDaily($today);
                $financeSeries = $this->transactions->summarizePeriodSeries($monthStart, $monthEnd);
                $appointmentSummary = $this->appointments->countDailySummary($today);
                $releasedToday = $this->examResults->countReleasedOnDate($today);
                $pendingExams = $this->examResults->countInAnalysis();
                $openClockIns = $this->timeEntries->countOpenOnDate($today);
                $activeEmployees = $this->employees->countActive();
                $nextUltrasoundCoverage = $this->dayOffService->findNextUltrasoundCoverage($target, 60);
                $advancesSummary = $this->advances->summarizeForMonth($month);

                return [
                    'date' => $today,
                    'daily_revenue' => $dailyRevenue,
                    'exams_released_today' => $releasedToday,
                    'exams_pending_count' => $pendingExams,
                    'appointments_today' => $appointmentSummary,
                    'team' => [
                        'active_employees' => $activeEmployees,
                        'open_time_entries_today' => $openClockIns,
                    ],
                    'next_ultrasound_coverage' => $nextUltrasoundCoverage,
                    'monthly_advances' => $advancesSummary,
                    'finance_series' => $financeSeries,
                    'overtime_balances' => $this->timeTrackingService->balancesForUser($user),
                ];
            },
        );
    }
}
