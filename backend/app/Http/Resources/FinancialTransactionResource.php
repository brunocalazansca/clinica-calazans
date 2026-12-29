<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\FinancialTransaction
 */
class FinancialTransactionResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $patientName = $this->whenLoaded('patient', fn () => $this->patient?->full_name);
        if (($patientName === null || $patientName === '') && $this->medication_movement_id !== null) {
            $patientName = 'Não informado';
        }

        $procedureName = $this->whenLoaded('examCatalog', fn () => $this->examCatalog?->name);
        if ($procedureName === null || $procedureName === '') {
            $procedureName = $this->item_label;
        }

        return [
            'id' => $this->id,
            'patient_id' => $this->patient_id,
            'patient_name' => $patientName,
            'exam_catalog_id' => $this->exam_catalog_id,
            'medication_movement_id' => $this->medication_movement_id,
            'exam_result_id' => $this->exam_result_id,
            'procedure_name' => $procedureName,
            'financial_category' => $this->financial_category,
            'payment_method' => $this->payment_method,
            'amount' => (float) $this->amount,
            'transaction_date' => $this->transaction_date?->toDateString(),
            'recorded_by' => $this->recorded_by,
            'recorded_by_name' => $this->whenLoaded('recorder', fn () => $this->recorder?->name),
            'notes' => $this->notes,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
