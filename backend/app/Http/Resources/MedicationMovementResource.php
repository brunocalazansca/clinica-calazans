<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\MedicationMovement
 */
class MedicationMovementResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'medication_id' => $this->medication_id,
            'medication_name' => $this->whenLoaded('medication', fn () => $this->medication?->name),
            'medication_unit' => $this->whenLoaded('medication', fn () => $this->medication?->unit),
            'type' => $this->type,
            'is_internal_use' => (bool) $this->is_internal_use,
            'quantity' => (int) $this->quantity,
            'unit_price' => round((float) $this->unit_price, 2),
            'total_price' => round((float) $this->total_price, 2),
            'movement_at' => $this->movement_at?->toIso8601String(),
            'batch_number' => $this->batch_number,
            'expiration_date' => $this->expiration_date?->toDateString(),
            'reason' => $this->reason,
            'patient_id' => $this->patient_id,
            'patient_name' => $this->whenLoaded('patient', fn () => $this->patient?->full_name),
            'user_id' => $this->user_id,
            'user_name' => $this->whenLoaded('user', fn () => $this->user?->name),
            'financial_transaction_id' => $this->whenLoaded(
                'financialTransaction',
                fn () => $this->financialTransaction?->id,
            ),
            'payment_method' => $this->whenLoaded(
                'financialTransaction',
                fn () => $this->financialTransaction?->payment_method,
            ),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
