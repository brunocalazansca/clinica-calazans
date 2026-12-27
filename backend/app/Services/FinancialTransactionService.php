<?php

namespace App\Services;

use App\Models\FinancialTransaction;
use App\Models\User;
use App\Repositories\Contracts\CashClosingRepositoryInterface;
use App\Repositories\Contracts\ExamCatalogRepositoryInterface;
use App\Repositories\Contracts\FinancialTransactionRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;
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
        return $this->transactions->findOrFail($id)->load(['patient', 'examCatalog', 'recorder']);
    }

    /**
     * Server-side pricing rule: never trust client-submitted amounts or categories.
     * Supports single (`exam_catalog_id`) or multiple (`exam_catalog_ids`) exams:
     * - 1 exam selected => highest unit price (`effectivePrice(..., 1)`).
     * - 2 or more exams selected => lower bundle unit price (`effectivePrice(..., count)`).
     *
     * @param  array<string, mixed>  $data
     * @return FinancialTransaction|array<int, FinancialTransaction>
     */
    public function create(User $user, array $data): FinancialTransaction|array
    {
        $transactionDate = (string) ($data['transaction_date'] ?? now(config('app.timezone'))->toDateString());

        if ($this->cashClosings->existsForDate($transactionDate)) {
            throw ValidationException::withMessages([
                'transaction_date' => ['Caixa já fechado para esta data.'],
            ]);
        }

        $paymentMethod = (string) $data['payment_method'];

        if (! empty($data['exam_catalog_ids']) && is_array($data['exam_catalog_ids'])) {
            $ids = array_values(array_filter($data['exam_catalog_ids'], fn ($id) => is_string($id) && $id !== ''));
            $selectedCount = count($ids);

            return DB::transaction(function () use ($user, $data, $ids, $selectedCount, $paymentMethod, $transactionDate): array {
                $created = [];
                foreach ($ids as $catalogId) {
                    $catalogItem = $this->catalog->findActiveOrFail($catalogId);
                    $computedAmount = $catalogItem->effectivePrice($paymentMethod, $selectedCount);

                    $created[] = $this->transactions->create([
                        'patient_id' => $data['patient_id'],
                        'exam_catalog_id' => $catalogItem->id,
                        'financial_category' => $catalogItem->financial_category,
                        'payment_method' => $paymentMethod,
                        'amount' => $computedAmount,
                        'transaction_date' => $transactionDate,
                        'recorded_by' => $user->id,
                        'notes' => $data['notes'] ?? null,
                    ])->load(['patient', 'examCatalog', 'recorder']);
                }

                return $created;
            });
        }

        $catalogItem = $this->catalog->findActiveOrFail((string) $data['exam_catalog_id']);
        $computedAmount = $catalogItem->effectivePrice($paymentMethod, 1);

        return $this->transactions->create([
            'patient_id' => $data['patient_id'],
            'exam_catalog_id' => $catalogItem->id,
            'financial_category' => $catalogItem->financial_category,
            'payment_method' => $paymentMethod,
            'amount' => $computedAmount,
            'transaction_date' => $transactionDate,
            'recorded_by' => $user->id,
            'notes' => $data['notes'] ?? null,
        ])->load(['patient', 'examCatalog', 'recorder']);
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
