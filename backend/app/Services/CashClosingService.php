<?php

namespace App\Services;

use App\Models\CashClosing;
use App\Models\FinancialTransaction;
use App\Models\User;
use App\Repositories\Contracts\CashClosingRepositoryInterface;
use App\Repositories\Contracts\FinancialTransactionRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class CashClosingService
{
    public function __construct(
        private readonly CashClosingRepositoryInterface $cashClosings,
        private readonly FinancialTransactionRepositoryInterface $transactions,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, CashClosing>
     */
    public function list(array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        return $this->cashClosings->paginate($filters, $perPage);
    }

    public function find(string $id): CashClosing
    {
        return $this->cashClosings->findOrFail($id);
    }

    /**
     * Computes all system totals strictly server-side and stamps the authenticated closer.
     *
     * @param  array<string, mixed>  $data
     */
    public function close(User $user, array $data): CashClosing
    {
        $closingDate = (string) ($data['closing_date'] ?? now(config('app.timezone'))->toDateString());

        return DB::transaction(function () use ($user, $data, $closingDate): CashClosing {
            if ($this->cashClosings->existsForDate($closingDate)) {
                throw ValidationException::withMessages([
                    'closing_date' => ['O caixa já foi fechado para esta data.'],
                ]);
            }

            $daily = $this->transactions->getForDate($closingDate);

            $systemCash = round((float) $daily->where('payment_method', 'Dinheiro')->sum('amount'), 2);
            $systemCard = round((float) $daily->where('payment_method', 'Cartão')->sum('amount'), 2);
            $totalLab = round((float) $daily->where('financial_category', 'Laboratorial')->sum('amount'), 2);
            $totalClinico = round((float) $daily->where('financial_category', 'Clínico')->sum('amount'), 2);
            $totalImagem = round((float) $daily->whereIn('financial_category', ['Ultrassonografia', 'Imagem'])->sum('amount'), 2);

            return $this->cashClosings->create([
                'closing_date' => $closingDate,
                'closed_by_user_id' => $user->id,
                'closed_by_name' => $user->name,
                'system_total_cash' => $systemCash,
                'system_total_card' => $systemCard,
                'declared_cash' => round((float) $data['declared_cash'], 2),
                'declared_card' => round((float) $data['declared_card'], 2),
                'total_laboratorial' => $totalLab,
                'total_clinico' => $totalClinico,
                'total_imagem' => $totalImagem,
                'notes' => $data['notes'] ?? null,
            ]);
        });
    }

    /**
     * Complete payload for cash closing PDF report (frontend jsPDF or backend DomPDF).
     *
     * @return array<string, mixed>
     */
    public function report(string $id): array
    {
        $closing = $this->cashClosings->findOrFail($id);
        $date = $closing->closing_date->toDateString();
        $daily = $this->transactions->getForDate($date);

        $grouped = [];
        foreach (['Laboratorial', 'Clínico', 'Ultrassonografia'] as $category) {
            $items = $category === 'Ultrassonografia'
                ? $daily->whereIn('financial_category', ['Ultrassonografia', 'Imagem'])->values()
                : $daily->where('financial_category', $category)->values();
            $grouped[$category] = [
                'category' => $category,
                'total_cash' => round((float) $items->where('payment_method', 'Dinheiro')->sum('amount'), 2),
                'total_card' => round((float) $items->where('payment_method', 'Cartão')->sum('amount'), 2),
                'total' => round((float) $items->sum('amount'), 2),
                'items' => $items->map(fn (FinancialTransaction $t): array => [
                    'id' => $t->id,
                    'patient_name' => $t->patient?->full_name ?? ($t->medication_movement_id ? 'Não informado' : '—'),
                    'exam_result_id' => $t->exam_result_id,
                    'medication_movement_id' => $t->medication_movement_id,
                    'procedure_name' => $t->examCatalog?->name ?? $t->item_label ?? '—',
                    'financial_category' => $t->financial_category,
                    'payment_method' => $t->payment_method,
                    'amount' => (float) $t->amount,
                    'transaction_date' => $t->transaction_date->toDateString(),
                    'notes' => $t->notes,
                ])->all(),
            ];
        }

        $cashDifference = round($closing->declared_cash - $closing->system_total_cash, 2);
        $cardDifference = round($closing->declared_card - $closing->system_total_card, 2);
        $systemTotal = round($closing->system_total_cash + $closing->system_total_card, 2);
        $declaredTotal = round($closing->declared_cash + $closing->declared_card, 2);

        return [
            'clinic_name' => config('app.name'),
            'closing' => [
                'id' => $closing->id,
                'closing_date' => $date,
                'closed_by_user_id' => $closing->closed_by_user_id,
                'closed_by_name' => $closing->closed_by_name,
                'created_at' => $closing->created_at?->toIso8601String(),
                'notes' => $closing->notes,
            ],
            'summary' => [
                'system_total_cash' => (float) $closing->system_total_cash,
                'declared_cash' => (float) $closing->declared_cash,
                'cash_difference' => $cashDifference,
                'system_total_card' => (float) $closing->system_total_card,
                'declared_card' => (float) $closing->declared_card,
                'card_difference' => $cardDifference,
                'system_total' => $systemTotal,
                'declared_total' => $declaredTotal,
                'total_difference' => round($declaredTotal - $systemTotal, 2),
                'by_category' => [
                    'Laboratorial' => (float) $closing->total_laboratorial,
                    'Clínico' => (float) $closing->total_clinico,
                    'Ultrassonografia' => (float) $closing->total_imagem,
                ],
            ],
            'categories' => array_values($grouped),
            'transactions' => $daily->map(fn (FinancialTransaction $t): array => [
                'id' => $t->id,
                'patient_id' => $t->patient_id,
                'patient_name' => $t->patient?->full_name ?? ($t->medication_movement_id ? 'Não informado' : '—'),
                'exam_catalog_id' => $t->exam_catalog_id,
                'exam_result_id' => $t->exam_result_id,
                'medication_movement_id' => $t->medication_movement_id,
                'procedure_name' => $t->examCatalog?->name ?? $t->item_label ?? '—',
                'financial_category' => $t->financial_category,
                'payment_method' => $t->payment_method,
                'amount' => (float) $t->amount,
                'transaction_date' => $t->transaction_date->toDateString(),
            ])->all(),
        ];
    }
}
