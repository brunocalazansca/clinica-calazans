<?php

namespace App\Services;

use App\Models\Medication;
use App\Models\MedicationMovement;
use App\Models\User;
use App\Repositories\Contracts\CashClosingRepositoryInterface;
use App\Repositories\Contracts\FinancialTransactionRepositoryInterface;
use App\Repositories\Contracts\MedicationMovementRepositoryInterface;
use App\Repositories\Contracts\MedicationRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Carbon;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class MedicationService
{
    public function __construct(
        private readonly MedicationRepositoryInterface $medications,
        private readonly MedicationMovementRepositoryInterface $movements,
        private readonly FinancialTransactionRepositoryInterface $financialTransactions,
        private readonly CashClosingRepositoryInterface $cashClosings,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, Medication>
     */
    public function list(array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        return $this->medications->paginate($filters, $perPage);
    }

    public function find(string $id): Medication
    {
        return $this->medications->findOrFail($id);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(array $data): Medication
    {
        $isInternalUse = array_key_exists('is_internal_use', $data)
            ? (bool) $data['is_internal_use']
            : false;

        return $this->medications->create([
            'name' => trim((string) $data['name']),
            'description' => isset($data['description']) && trim((string) $data['description']) !== ''
                ? trim((string) $data['description'])
                : null,
            'unit' => trim((string) $data['unit']),
            'current_stock' => (int) ($data['current_stock'] ?? 0),
            'min_stock' => (int) ($data['min_stock'] ?? 5),
            'unit_price' => $isInternalUse ? 0.0 : round((float) ($data['unit_price'] ?? 0), 2),
            'active' => array_key_exists('active', $data) ? (bool) $data['active'] : true,
            'is_internal_use' => $isInternalUse,
        ]);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(string $id, array $data): Medication
    {
        $medication = $this->medications->findOrFail($id);

        if (isset($data['name'])) {
            $data['name'] = trim((string) $data['name']);
        }
        if (isset($data['unit'])) {
            $data['unit'] = trim((string) $data['unit']);
        }
        if (array_key_exists('description', $data)) {
            $data['description'] = $data['description'] !== null && trim((string) $data['description']) !== ''
                ? trim((string) $data['description'])
                : null;
        }
        $resultingInternalUse = array_key_exists('is_internal_use', $data)
            ? (bool) $data['is_internal_use']
            : (bool) $medication->is_internal_use;

        if (array_key_exists('is_internal_use', $data)) {
            $data['is_internal_use'] = $resultingInternalUse;
        }
        if ($resultingInternalUse) {
            $data['unit_price'] = 0.0;
        } elseif (array_key_exists('unit_price', $data)) {
            $data['unit_price'] = round((float) ($data['unit_price'] ?? 0), 2);
        }

        return $this->medications->update($medication, $data);
    }

    /**
     * Soft-deactivates medications that already have movement history to preserve audit integrity;
     * physically deletes medications with no movement history.
     *
     * @return array{deleted: bool, deactivated: bool}
     */
    public function delete(string $id): array
    {
        $medication = $this->medications->findOrFail($id);

        if ($medication->movements()->exists()) {
            $this->medications->update($medication, ['active' => false]);

            return ['deleted' => false, 'deactivated' => true];
        }

        $this->medications->delete($medication);

        return ['deleted' => true, 'deactivated' => false];
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, MedicationMovement>
     */
    public function listMovements(array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        return $this->movements->paginate($filters, $perPage);
    }

    /**
     * Registers a stock entry or exit atomically inside a DB transaction:
     * - `entrada`: adds quantity to `current_stock` and updates medication `unit_price` if provided.
     * - `saida`: validates `current_stock >= quantity` (422 otherwise) and subtracts quantity.
     * Always computes `total_price = quantity * unit_price` server-side and records authenticated `user_id`.
     *
     * @param  array<string, mixed>  $data
     */
    public function registerMovement(User $actor, array $data): MedicationMovement
    {
        return DB::transaction(function () use ($actor, $data): MedicationMovement {
            $medication = $this->medications->findForUpdate((string) $data['medication_id']);

            if (! $medication->active) {
                throw ValidationException::withMessages([
                    'medication_id' => ['Este medicamento está inativo e não aceita novas movimentações.'],
                ]);
            }

            $type = (string) $data['type'];
            $quantity = (int) $data['quantity'];
            $isInternalUse = (bool) $medication->is_internal_use;
            // Server-authoritative pricing: on 'saida' (sale/exit), NEVER trust client-submitted unit_price.
            $hasCustomPrice = $type === 'entrada'
                && ! $isInternalUse
                && array_key_exists('unit_price', $data)
                && $data['unit_price'] !== null
                && $data['unit_price'] !== '';
            $unitPrice = $isInternalUse
                ? 0.0
                : ($hasCustomPrice
                    ? round((float) $data['unit_price'], 2)
                    : round((float) $medication->unit_price, 2));
            $totalPrice = $isInternalUse ? 0.0 : round($quantity * $unitPrice, 2);

            if ($type === 'saida') {
                if ($medication->current_stock < $quantity) {
                    throw ValidationException::withMessages([
                        'quantity' => ['Estoque insuficiente para esta saída'],
                    ]);
                }

                $this->medications->update($medication, [
                    'current_stock' => $medication->current_stock - $quantity,
                ]);
            } else {
                $medicationUpdates = [
                    'current_stock' => $medication->current_stock + $quantity,
                ];
                if (! $isInternalUse && $hasCustomPrice) {
                    $medicationUpdates['unit_price'] = $unitPrice;
                }
                $this->medications->update($medication, $medicationUpdates);
            }

            $movementAt = ! empty($data['movement_at'])
                ? Carbon::parse((string) $data['movement_at'])
                : now();

            $shouldRecordSale = $type === 'saida' && ! $isInternalUse && $totalPrice > 0;
            $transactionDate = $movementAt
                ->copy()
                ->timezone((string) config('app.timezone', 'America/Sao_Paulo'))
                ->toDateString();

            if ($shouldRecordSale && $this->cashClosings->existsForDate($transactionDate)) {
                throw ValidationException::withMessages([
                    'movement_at' => ['Caixa já fechado para esta data.'],
                ]);
            }

            // Always inherit `is_internal_use` from the item snapshot at movement time.
            // Internal-use items/movements are strictly isolated from financial_transactions
            // and cash_closings calculations.
            $movement = $this->movements->create([
                'medication_id' => $medication->id,
                'type' => $type,
                'is_internal_use' => $isInternalUse,
                'quantity' => $quantity,
                'unit_price' => $unitPrice,
                'total_price' => $totalPrice,
                'movement_at' => $movementAt,
                'batch_number' => isset($data['batch_number']) && trim((string) $data['batch_number']) !== ''
                    ? trim((string) $data['batch_number'])
                    : null,
                'expiration_date' => $data['expiration_date'] ?? null,
                'reason' => isset($data['reason']) && trim((string) $data['reason']) !== ''
                    ? trim((string) $data['reason'])
                    : null,
                'patient_id' => $data['patient_id'] ?? null,
                'user_id' => $actor->id,
            ]);

            if ($shouldRecordSale) {
                $paymentMethod = ! empty($data['payment_method'])
                    ? (string) $data['payment_method']
                    : 'Dinheiro';
                $itemLabel = sprintf('%s (%d %s)', $medication->name, $quantity, $medication->unit);

                $this->financialTransactions->create([
                    'patient_id' => $data['patient_id'] ?? null,
                    'exam_catalog_id' => null,
                    'medication_movement_id' => $movement->id,
                    'item_label' => $itemLabel,
                    'financial_category' => 'Clínico',
                    'payment_method' => $paymentMethod,
                    'amount' => $totalPrice,
                    'transaction_date' => $transactionDate,
                    'recorded_by' => $actor->id,
                    'notes' => $movement->reason
                        ? 'Venda de medicamento: '.$movement->reason
                        : 'Venda automática via estoque de medicamentos',
                ]);
            }

            return $movement->load(['medication', 'user', 'patient', 'financialTransaction']);
        });
    }

    /**
     * @return array<string, mixed>
     */
    public function summary(?bool $isInternalUse = null): array
    {
        $tz = (string) config('app.timezone', 'America/Sao_Paulo');
        $now = now($tz);

        $todayStart = $now->copy()->startOfDay()->format('Y-m-d H:i:s');
        $tomorrowStart = $now->copy()->addDay()->startOfDay()->format('Y-m-d H:i:s');
        $monthStart = $now->copy()->startOfMonth()->startOfDay()->format('Y-m-d H:i:s');
        $nextMonthStart = $now->copy()->addMonth()->startOfMonth()->startOfDay()->format('Y-m-d H:i:s');

        $stockMetrics = $this->medications->summaryMetrics($isInternalUse);
        $movementStats = $this->movements->summaryStats(
            $todayStart,
            $tomorrowStart,
            $monthStart,
            $nextMonthStart,
            $isInternalUse,
        );

        return array_merge($stockMetrics, $movementStats, [
            'month' => $now->format('Y-m'),
            'is_internal_use_filter' => $isInternalUse,
        ]);
    }
}
