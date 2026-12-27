<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\User
 */
class UserResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'username' => $this->username,
            'email' => $this->email,
            'cpf' => $this->cpf,
            'phone' => $this->phone,
            'birth_date' => $this->birth_date?->toDateString(),
            'role' => $this->primaryRole(),
            'roles' => $this->getRoleNames()->values()->all(),
            'permissions' => $this->getAllPermissions()->pluck('name')->values()->all(),
            'has_quick_pin' => ! empty($this->quick_pin_hash),
            'active' => $this->isActive(),
            'onboarding_completed_at' => $this->onboarding_completed_at?->toIso8601String(),
            'needs_onboarding' => $this->needsOnboarding(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
