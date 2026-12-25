<?php

namespace App\Services;

use App\Models\FinancialTransaction;
use App\Models\User;
use App\Repositories\Contracts\CashClosingRepositoryInterface;
use App\Repositories\Contracts\ExamCatalogRepositoryInterface;
use App\Repositories\Contracts\FinancialTransactionRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Validation\ValidationException;

class FinancialTransactionService
{
    public function __construct(
        private readonly FinancialTransactionRepositoryInterface $transactions,
        private readonly ExamCatalogRepositoryInterface $catalog,
        private readonly CashClosingRepositoryInterface $cashClosings,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, FinancialTransaction>
     */
    public function list(array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        return $this->transactions->paginate($filters, $perPage);
    }

    public function find(string $id): FinancialTransaction
    {
        return $this->transactions->findOrFail($id)->load(['patient', 'examCatalog']);
    }

    /**
     * Server-side pricing rule: never trust client-submitted amounts or categories.
     *
     * @param  array<string, mixed>  $data
     */
    public function create(User $user, array $data): FinancialTransaction
    {
        $transactionDate = (string) ($data['transaction_date'] ?? now(config('app.timezone'))->toDateString());

        if ($this->cashClosings->existsForDate($transactionDate)) {
            throw ValidationException::withMessages([
                'transaction_date' => ['Caixa já fechado para esta data.'],
            ]);
        }

        $catalogItem = $this->catalog->findActiveOrFail((string) $data['exam_catalog_id']);
        $paymentMethod = (string) $data['payment_method'];
        $computedAmount = $paymentMethod === 'Dinheiro'
            ? (float) $catalogItem->price_cash
            : (float) $catalogItem->price_card;

        return $this->transactions->create([
            'patient_id' => $data['patient_id'],
            'exam_catalog_id' => $catalogItem->id,
            'financial_category' => $catalogItem->financial_category,
            'payment_method' => $paymentMethod,
            'amount' => $computedAmount,
            'transaction_date' => $transactionDate,
            'recorded_by' => $user->id,
            'notes' => $data['notes'] ?? null,
        ])->load(['patient', 'examCatalog']);
    }

    public function delete(string $id): bool
    {
        $transaction = $this->transactions->findOrFail($id);

        if ($this->cashClosings->existsForDate($transaction->transaction_date->toDateString())) {
            throw ValidationException::withMessages([
                'transaction_date' => ['Não é possível excluir um recebimento após o fechamento do caixa.'],
            ]);
        }

        return $this->transactions->delete($transaction);
    }
}
