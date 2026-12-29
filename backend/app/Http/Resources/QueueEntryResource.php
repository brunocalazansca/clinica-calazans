<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\QueueEntry
 */
class QueueEntryResource extends JsonResource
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
            'patient_cpf' => $this->whenLoaded('patient', fn () => $this->patient?->cpf),
            'doctor_id' => $this->doctor_id,
            'doctor_name' => $this->whenLoaded('doctor', fn () => $this->doctor?->full_name),
            'doctor_specialty' => $this->whenLoaded('doctor', fn () => $this->doctor?->specialty),
            'doctor_crm' => $this->whenLoaded('doctor', fn () => $this->doctor?->crm),
            'appointment_id' => $this->appointment_id,
            'exam_result_id' => $this->exam_result_id,
            'exam_result' => $this->whenLoaded('examResult', fn () => $this->examResult ? [
                'id' => $this->examResult->id,
                'title' => $this->examResult->title,
                'category' => $this->examResult->category,
                'status' => $this->examResult->status,
                'has_file' => $this->examResult->file_path !== null,
            ] : null),
            'visit_id' => $this->whenLoaded('clinicalVisit', fn () => $this->clinicalVisit?->id),
            'service_type' => $this->service_type,
            'priority' => $this->priority,
            'status' => $this->status,
            'called_at' => $this->called_at?->toIso8601String(),
            'started_at' => $this->started_at?->toIso8601String(),
            'finished_at' => $this->finished_at?->toIso8601String(),
            'notes' => $this->notes,
            'created_by' => $this->created_by,
            'created_by_name' => $this->whenLoaded('creator', fn () => $this->creator?->name),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
