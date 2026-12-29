<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\ExamResult
 */
class ExamResultResource extends JsonResource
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
            'patient_username' => $this->whenLoaded('patient', fn () => $this->patient?->user?->username),
            'patient_portal_password' => $this->whenLoaded(
                'patient',
                fn () => $request->user()?->isStaff() ? $this->patient?->decryptedPortalPassword() : null,
            ),
            'doctor_id' => $this->doctor_id,
            'doctor_name' => $this->whenLoaded('doctor', fn () => $this->doctor?->full_name),
            'queue_entry_id' => $this->whenLoaded('queueEntry', fn () => $this->queueEntry?->id),
            'uploaded_by' => $this->uploaded_by,
            'category' => $this->category,
            'title' => $this->title,
            'exam_date' => $this->exam_date?->toDateString(),
            'has_file' => $this->file_path !== null,
            'file_name' => $this->file_path ? basename($this->file_path) : null,
            'status' => $this->status,
            'notes' => $this->notes,
            'released_at' => $this->released_at?->toIso8601String(),
            'delivered_at' => $this->delivered_at?->toIso8601String(),
            'viewed_at' => $this->viewed_at?->toIso8601String(),
            'downloaded_at' => $this->downloaded_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
