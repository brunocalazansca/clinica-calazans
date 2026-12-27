<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\Patient
 */
class PatientResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'user_id' => $this->user_id,
            'username' => $this->user?->username,
            'full_name' => $this->full_name,
            'cpf' => $this->cpf,
            'birth_date' => $this->birth_date?->toDateString(),
            'phone' => $this->phone,
            'email' => $this->email,
            'portal_credentials' => $this->when(
                $this->getAttribute('portal_credentials') !== null,
                fn () => $this->getAttribute('portal_credentials'),
            ),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
