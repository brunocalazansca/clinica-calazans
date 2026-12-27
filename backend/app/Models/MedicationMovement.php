<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

class MedicationMovement extends Model
{
    use HasUuids;

    public const TYPES = [
        'entrada',
        'saida',
    ];

    protected $fillable = [
        'medication_id',
        'type',
        'is_internal_use',
        'quantity',
        'unit_price',
        'total_price',
        'movement_at',
        'batch_number',
        'expiration_date',
        'reason',
        'patient_id',
        'user_id',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'is_internal_use' => 'boolean',
            'quantity' => 'integer',
            'unit_price' => 'float',
            'total_price' => 'float',
            'movement_at' => 'datetime',
            'expiration_date' => 'date:Y-m-d',
        ];
    }

    public function medication(): BelongsTo
    {
        return $this->belongsTo(Medication::class);
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function financialTransaction(): HasOne
    {
        return $this->hasOne(FinancialTransaction::class, 'medication_movement_id');
    }
}
