<?php

namespace App\Services;

use App\Models\Appointment;
use App\Models\ExamResult;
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

                $recentExams = ExamResult::query()
                    ->select(['id', 'patient_id', 'doctor_id', 'category', 'title', 'exam_date', 'status', 'released_at'])
                    ->with(['patient:id,full_name', 'doctor:id,full_name'])
                    ->orderByDesc('exam_date')
                    ->orderByDesc('created_at')
                    ->limit(5)
                    ->get()
                    ->map(static fn (ExamResult $exam): array => [
                        'id' => $exam->id,
                        'patient_id' => $exam->patient_id,
                        'patient_name' => $exam->patient?->full_name,
                        'doctor_id' => $exam->doctor_id,
                        'doctor_name' => $exam->doctor?->full_name,
                        'category' => $exam->category,
                        'title' => $exam->title,
                        'exam_date' => $exam->exam_date?->toDateString(),
                        'status' => $exam->status,
                        'released_at' => $exam->released_at?->toIso8601String(),
                    ])
                    ->values()
                    ->all();

                $todayAppointmentsQuery = Appointment::query()
                    ->select(['id', 'patient_id', 'doctor_id', 'scheduled_date', 'scheduled_time', 'exam_or_consult_type', 'status'])
                    ->with(['patient:id,full_name', 'doctor:id,full_name']);
                if ($todayAppointmentsQuery->getConnection()->getDriverName() === 'pgsql') {
                    $todayAppointmentsQuery->where('scheduled_date', $today);
                } else {
                    $todayAppointmentsQuery->whereDate('scheduled_date', $today);
                }

                $todayAppointments = $todayAppointmentsQuery
                    ->orderBy('scheduled_time')
                    ->limit(6)
                    ->get()
                    ->map(static fn (Appointment $appt): array => [
                        'id' => $appt->id,
                        'patient_id' => $appt->patient_id,
                        'patient_name' => $appt->patient?->full_name,
                        'doctor_id' => $appt->doctor_id,
                        'doctor_name' => $appt->doctor?->full_name,
                        'scheduled_date' => $appt->scheduled_date?->toDateString(),
                        'scheduled_time' => $appt->scheduled_time,
                        'exam_or_consult_type' => $appt->exam_or_consult_type,
                        'status' => $appt->status,
                    ])
                    ->values()
                    ->all();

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
                    'recent_exams' => $recentExams,
                    'today_appointments' => $todayAppointments,
                ];
            },
            CacheKeys::TTL_DASHBOARD_METRICS,
        );
    }
}
