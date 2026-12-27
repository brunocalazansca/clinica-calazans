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
            'full_name' => $this->full_name,
            'crm' => $this->crm,
            'specialty' => $this->specialty,
            'active' => (bool) $this->active,
            'needs_onboarding' => $this->relationLoaded('user') && $this->user !== null
                ? $this->user->needsOnboarding()
                : false,
            'onboarding_completed_at' => $this->relationLoaded('user')
                ? $this->user?->onboarding_completed_at?->toIso8601String()
                : null,
            'activation_url' => $this->when(
                $this->getAttribute('activation_url') !== null,
                fn () => $this->getAttribute('activation_url'),
            ),
            'activation_expires_at' => $this->when(
                $this->getAttribute('activation_expires_at') !== null,
                fn () => $this->getAttribute('activation_expires_at'),
            ),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
