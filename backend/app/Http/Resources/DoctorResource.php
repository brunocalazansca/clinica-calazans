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
        $actor = $request->user();
        $canViewPersonalData = $actor !== null && (
            $actor->hasRole('admin')
            || ($this->user_id !== null && (int) $this->user_id === (int) $actor->id)
        );

        return [
            'id' => $this->id,
            'user_id' => $this->when($canViewPersonalData, $this->user_id),
            'email' => $this->when($canViewPersonalData && $this->relationLoaded('user'), fn () => $this->user?->email),
            'cpf' => $this->when($canViewPersonalData && $this->relationLoaded('user'), fn () => $this->user?->cpf),
            'phone' => $this->when($canViewPersonalData && $this->relationLoaded('user'), fn () => $this->user?->phone),
            'full_name' => $this->full_name,
            'crm' => $this->crm,
            'specialty' => $this->specialty,
            'active' => (bool) $this->active,
            'needs_onboarding' => false,
            'onboarding_completed_at' => $this->when(
                $canViewPersonalData && $this->relationLoaded('user'),
                fn () => $this->user?->onboarding_completed_at?->toIso8601String(),
            ),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
