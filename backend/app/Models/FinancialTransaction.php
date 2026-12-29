<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class FinancialTransaction extends Model
{
    use HasUuids;

    public const PAYMENT_METHODS = [
        'Dinheiro',
        'Cartão',
    ];

    protected $fillable = [
        'patient_id',
        'exam_catalog_id',
        'medication_movement_id',
        'exam_result_id',
        'item_label',
        'financial_category',
        'payment_method',
        'amount',
        'transaction_date',
        'recorded_by',
        'notes',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'amount' => 'float',
            'transaction_date' => 'date:Y-m-d',
        ];
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function examCatalog(): BelongsTo
    {
        return $this->belongsTo(ExamCatalog::class);
    }

    public function medicationMovement(): BelongsTo
    {
        return $this->belongsTo(MedicationMovement::class);
    }

    public function examResult(): BelongsTo
    {
        return $this->belongsTo(ExamResult::class, 'exam_result_id');
    }

    public function recorder(): BelongsTo
    {
        return $this->belongsTo(User::class, 'recorded_by');
    }
}
