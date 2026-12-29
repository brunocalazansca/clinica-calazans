<?php

namespace App\Services;

use App\Models\ExamResult;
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
     * Shared server-side source of truth for recording transactions from active catalog items (RN-016, RN-017, RN-018).
     * Reused by both `/financeiro` manual/batch entries and automatic exam registration in `/resultados`.
     *
     * @param  array<int, string>  $catalogIds
     * @return array<int, FinancialTransaction>
     */
    public function createForCatalogItems(
        User $user,
        string $patientId,
        array $catalogIds,
        string $paymentMethod,
        ?string $transactionDate = null,
        ?string $notes = null,
        ?string $examResultId = null,
    ): array {
        $resolvedDate = $transactionDate ?: now((string) config('app.timezone', 'America/Sao_Paulo'))->toDateString();

        if ($this->cashClosings->existsForDate($resolvedDate)) {
            throw ValidationException::withMessages([
                'transaction_date' => ['Caixa já fechado para esta data.'],
            ]);
        }

        $ids = array_values(array_unique(array_filter(
            $catalogIds,
            fn ($id) => is_string($id) && trim($id) !== '',
        )));

        if ($ids === []) {
            throw ValidationException::withMessages([
                'exam_catalog_ids' => ['Selecione ao menos um exame ou procedimento ativo do catálogo.'],
            ]);
        }

        $selectedCount = count($ids);

        return DB::transaction(function () use ($user, $patientId, $ids, $selectedCount, $paymentMethod, $resolvedDate, $notes, $examResultId): array {
            $created = [];
            foreach ($ids as $catalogId) {
                $catalogItem = $this->catalog->findActiveOrFail($catalogId);
                $computedAmount = $catalogItem->effectivePrice($paymentMethod, $selectedCount);

                $created[] = $this->transactions->create([
                    'patient_id' => $patientId,
                    'exam_catalog_id' => $catalogItem->id,
                    'exam_result_id' => $examResultId,
                    'financial_category' => $catalogItem->financial_category,
                    'payment_method' => $paymentMethod,
                    'amount' => $computedAmount,
                    'transaction_date' => $resolvedDate,
                    'recorded_by' => $user->id,
                    'notes' => $notes,
                ])->load(['patient', 'examCatalog', 'recorder']);
            }

            return $created;
        });
    }

    /**
     * Records a fixed-price clinical exam transaction (R$ 150,00) linked to an exam result (RN-018).
     */
    public function createFixedClinicalForExam(
        User $user,
        string $patientId,
        string $examResultId,
        string $itemLabel,
        string $paymentMethod,
        ?string $transactionDate = null,
        ?string $notes = null,
    ): FinancialTransaction {
        $resolvedDate = $transactionDate ?: now((string) config('app.timezone', 'America/Sao_Paulo'))->toDateString();

        if ($this->cashClosings->existsForDate($resolvedDate)) {
            throw ValidationException::withMessages([
                'transaction_date' => ['Caixa já fechado para esta data.'],
            ]);
        }

        return $this->transactions->create([
            'patient_id' => $patientId,
            'exam_catalog_id' => null,
            'exam_result_id' => $examResultId,
            'item_label' => $itemLabel,
            'financial_category' => 'Clínico',
            'payment_method' => $paymentMethod,
            'amount' => ExamResult::CLINICAL_FIXED_PRICE,
            'transaction_date' => $resolvedDate,
            'recorded_by' => $user->id,
            'notes' => $notes,
        ])->load(['patient', 'examCatalog', 'recorder']);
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
        $transactionDate = (string) ($data['transaction_date'] ?? now((string) config('app.timezone', 'America/Sao_Paulo'))->toDateString());
        $paymentMethod = (string) $data['payment_method'];
        $notes = isset($data['notes']) ? (string) $data['notes'] : null;

        if (! empty($data['exam_catalog_ids']) && is_array($data['exam_catalog_ids'])) {
            return $this->createForCatalogItems(
                $user,
                (string) $data['patient_id'],
                $data['exam_catalog_ids'],
                $paymentMethod,
                $transactionDate,
                $notes,
            );
        }

        $created = $this->createForCatalogItems(
            $user,
            (string) $data['patient_id'],
            [(string) $data['exam_catalog_id']],
            $paymentMethod,
            $transactionDate,
            $notes,
        );

        return $created[0];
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
