<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\Employee
 */
class EmployeeResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'user_id' => $this->user_id,
            'full_name' => $this->full_name,
            'cpf' => $this->cpf,
            'email' => $this->email ?: ($this->relationLoaded('user') ? $this->user?->email : null),
            'phone' => $this->whenLoaded('user', fn () => $this->user?->phone),
            'job_title' => $this->job_title,
            'department' => $this->department,
            'base_salary' => (float) $this->base_salary,
            'daily_hours_target' => (int) $this->daily_hours_target,
            'expected_lunch_out' => $this->expected_lunch_out,
            'expected_clock_out' => $this->expected_clock_out,
            'hire_date' => $this->hire_date?->toDateString(),
            'active' => (bool) $this->active,
            'needs_onboarding' => false,
            'onboarding_completed_at' => $this->relationLoaded('user')
                ? $this->user?->onboarding_completed_at?->toIso8601String()
                : null,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
