<?php

namespace App\Services;

use App\Models\User;
use App\Repositories\Contracts\AppointmentRepositoryInterface;
use App\Repositories\Contracts\EmployeeRepositoryInterface;
use App\Repositories\Contracts\ExamResultRepositoryInterface;
use App\Repositories\Contracts\FinancialTransactionRepositoryInterface;
use App\Repositories\Contracts\SalaryAdvanceRepositoryInterface;
use App\Repositories\Contracts\TimeEntryRepositoryInterface;
use App\Support\CacheKeys;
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

                // Consolidated single-query aggregations (reduces Supabase round-trips)
                $financeData = $this->transactions->summarizePeriodWithDaily($monthStart, $monthEnd, $today);
                $appointmentSummary = $this->appointments->countDailySummary($today);
                $examSummary = $this->examResults->summarizeDashboard($today);
                $openClockIns = $this->timeEntries->countOpenOnDate($today);
                $employeeStats = $this->employees->countDashboardStats();
                $nextUltrasoundCoverage = $this->dayOffService->findNextUltrasoundCoverage(
                    $target,
                    60,
                    $employeeStats['active_receptionists'],
                );
                $advancesSummary = $this->advances->summarizeForMonth($month);

                return [
                    'date' => $today,
                    'daily_revenue' => $financeData['daily_revenue'],
                    'exams_released_today' => $examSummary['released_on_date'],
                    'exams_pending_count' => $examSummary['in_analysis'],
                    'appointments_today' => $appointmentSummary,
                    'team' => [
                        'active_employees' => $employeeStats['active_employees'],
                        'open_time_entries_today' => $openClockIns,
                    ],
                    'next_ultrasound_coverage' => $nextUltrasoundCoverage,
                    'monthly_advances' => $advancesSummary,
                    'finance_series' => $financeData['finance_series'],
                    'overtime_balances' => $this->timeTrackingService->balancesForUser($user),
                ];
            },
            CacheKeys::TTL_DASHBOARD_METRICS,
        );
    }
}
