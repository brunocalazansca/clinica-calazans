<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\TimeEntry
 */
class TimeEntryResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'employee_id' => $this->employee_id,
            'employee_name' => $this->whenLoaded('employee', fn () => $this->employee?->full_name),
            'entry_date' => $this->entry_date?->toDateString(),
            'clock_in' => $this->clock_in,
            'lunch_out' => $this->lunch_out,
            'lunch_in' => $this->lunch_in,
            'clock_out' => $this->clock_out,
            'overtime_minutes' => (int) $this->overtime_minutes,
            'notes' => $this->notes,
        ];
    }
}
