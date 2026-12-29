<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\Doctor
 */
class DoctorResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'user_id' => $this->user_id,
            'email' => $this->whenLoaded('user', fn () => $this->user?->email),
            'cpf' => $this->whenLoaded('user', fn () => $this->user?->cpf),
            'phone' => $this->whenLoaded('user', fn () => $this->user?->phone),
            'full_name' => $this->full_name,
            'crm' => $this->crm,
            'specialty' => $this->specialty,
            'active' => (bool) $this->active,
            'needs_onboarding' => false,
            'onboarding_completed_at' => $this->relationLoaded('user')
                ? $this->user?->onboarding_completed_at?->toIso8601String()
                : null,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
