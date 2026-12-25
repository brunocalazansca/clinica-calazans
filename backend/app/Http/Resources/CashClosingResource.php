<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\CashClosing
 */
class CashClosingResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'closing_date' => $this->closing_date?->toDateString(),
            'closed_by_user_id' => $this->closed_by_user_id,
            'closed_by_name' => $this->closed_by_name,
            'system_total_cash' => (float) $this->system_total_cash,
            'system_total_card' => (float) $this->system_total_card,
            'declared_cash' => (float) $this->declared_cash,
            'declared_card' => (float) $this->declared_card,
            'cash_difference' => round((float) $this->declared_cash - (float) $this->system_total_cash, 2),
            'card_difference' => round((float) $this->declared_card - (float) $this->system_total_card, 2),
            'total_laboratorial' => (float) $this->total_laboratorial,
            'total_clinico' => (float) $this->total_clinico,
            'total_imagem' => (float) $this->total_imagem,
            'notes' => $this->notes,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
