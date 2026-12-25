<?php

namespace App\Services;

use App\Models\User;
use App\Repositories\Contracts\AppointmentRepositoryInterface;
use App\Repositories\Contracts\EmployeeRepositoryInterface;
use App\Repositories\Contracts\ExamResultRepositoryInterface;
use App\Repositories\Contracts\FinancialTransactionRepositoryInterface;
use App\Repositories\Contracts\SalaryAdvanceRepositoryInterface;
use App\Repositories\Contracts\TimeEntryRepositoryInterface;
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
    ) {}

    /**
     * Replaces legacy `getClinicData` summary & `clinic_metrics` RPC.
     *
     * @return array<string, mixed>
     */
    public function metrics(User $user, ?string $day = null): array
    {
        $target = $day
            ? Carbon::parse($day, config('app.timezone'))
            : now(config('app.timezone'));

        $today = $target->toDateString();
        $month = $target->format('Y-m');
        $monthStart = $target->copy()->startOfMonth()->subDays(6)->toDateString();
        $monthEnd = $target->copy()->endOfMonth()->toDateString();

        $dailyTransactions = $this->transactions->getForDate($today);
        $dailyCash = round((float) $dailyTransactions->where('payment_method', 'Dinheiro')->sum('amount'), 2);
        $dailyCard = round((float) $dailyTransactions->where('payment_method', 'Cartão')->sum('amount'), 2);

        $periodTransactions = $this->transactions->getBetweenDates($monthStart, $monthEnd);
        $financeSeries = $periodTransactions
            ->groupBy(fn ($t) => $t->transaction_date->toDateString().'|'.$t->financial_category.'|'.$t->payment_method)
            ->map(function ($group): array {
                $first = $group->first();

                return [
                    'transaction_date' => $first->transaction_date->toDateString(),
                    'financial_category' => $first->financial_category,
                    'payment_method' => $first->payment_method,
                    'amount' => round((float) $group->sum('amount'), 2),
                ];
            })
            ->values()
            ->all();

        $appointmentSummary = $this->appointments->countDailySummary($today);
        $releasedToday = $this->examResults->countReleasedOnDate($today);
        $openClockIns = $this->timeEntries->countOpenOnDate($today);
        $activeEmployees = $this->employees->countActive();

        $nextUltrasoundCoverage = $this->findNextUltrasoundCoverage($target);

        $monthAdvances = $this->advances->getForMonth($month);
        $advancesSummary = [
            'month' => $month,
            'total_all' => round((float) $monthAdvances->sum('amount'), 2),
            'total_pending' => round((float) $monthAdvances->where('status', 'Pendente')->sum('amount'), 2),
            'pending_count' => $monthAdvances->where('status', 'Pendente')->count(),
            'total_approved' => round((float) $monthAdvances->where('status', 'Aprovado')->sum('amount'), 2),
            'total_deducted' => round((float) $monthAdvances->where('status', 'Descontado na Folha')->sum('amount'), 2),
        ];

        return [
            'date' => $today,
            'daily_revenue' => [
                'cash' => $dailyCash,
                'card' => $dailyCard,
                'total' => round($dailyCash + $dailyCard, 2),
                'receipts_count' => $dailyTransactions->count(),
            ],
            'exams_released_today' => $releasedToday,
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
    }

    /**
     * @return array{day: string, ultrasound: bool, remaining: int, available: bool}|null
     */
    private function findNextUltrasoundCoverage(Carbon $from): ?array
    {
        for ($offset = 0; $offset <= 60; $offset++) {
            $date = $from->copy()->addDays($offset)->toDateString();
            $coverage = $this->dayOffService->coverageForDate($date);
            if ($coverage['ultrasound']) {
                return $coverage;
            }
        }

        return null;
    }
}
