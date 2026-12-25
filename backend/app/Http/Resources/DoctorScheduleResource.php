<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\DoctorSchedule
 */
class DoctorScheduleResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'doctor_id' => $this->doctor_id,
            'doctor_name' => $this->whenLoaded('doctor', fn () => $this->doctor?->full_name),
            'day_of_week' => $this->day_of_week,
            'specific_date' => $this->specific_date?->toDateString(),
            'start_time' => $this->start_time,
            'end_time' => $this->end_time,
            'service_type' => $this->service_type,
            'has_ultrasound' => (bool) $this->has_ultrasound,
            'slot_duration_minutes' => (int) $this->slot_duration_minutes,
            'active' => (bool) $this->active,
        ];
    }
}
