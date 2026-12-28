<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\ClinicalVisit
 */
class ClinicalVisitResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'patient_id' => $this->patient_id,
            'patient_name' => $this->whenLoaded('patient', fn () => $this->patient?->full_name),
            'doctor_id' => $this->doctor_id,
            'doctor_name' => $this->whenLoaded('doctor', fn () => $this->doctor?->full_name),
            'doctor_crm' => $this->whenLoaded('doctor', fn () => $this->doctor?->crm),
            'queue_entry_id' => $this->queue_entry_id,
            'visit_date' => $this->visit_date?->toDateString(),
            'chief_complaint' => $this->chief_complaint,
            'anamnesis' => $this->anamnesis,
            'physical_exam' => $this->physical_exam,
            'diagnosis' => $this->diagnosis,
            'conduct' => $this->conduct,
            'status' => $this->status,
            'documents_count' => $this->when(
                $this->getAttribute('documents_count') !== null || $this->relationLoaded('documents'),
                fn () => $this->getAttribute('documents_count') !== null
                    ? (int) $this->getAttribute('documents_count')
                    : $this->documents->count(),
            ),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
