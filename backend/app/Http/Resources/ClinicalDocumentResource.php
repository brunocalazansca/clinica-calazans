<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\ClinicalDocument
 */
class ClinicalDocumentResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'visit_id' => $this->visit_id,
            'patient_id' => $this->patient_id,
            'patient_name' => $this->whenLoaded('patient', fn () => $this->patient?->full_name),
            'doctor_id' => $this->doctor_id,
            'doctor_name' => $this->whenLoaded('doctor', fn () => $this->doctor?->full_name),
            'doctor_crm' => $this->whenLoaded('doctor', fn () => $this->doctor?->crm),
            'doctor_specialty' => $this->whenLoaded('doctor', fn () => $this->doctor?->specialty),
            'type' => $this->type,
            'title' => $this->title,
            'content' => $this->content,
            'pdf_settings' => $this->normalizedPdfSettings(),
            'issued_at' => $this->issued_at?->toIso8601String(),
            'created_by' => $this->created_by,
            'created_by_name' => $this->whenLoaded('creator', fn () => $this->creator?->name),
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
