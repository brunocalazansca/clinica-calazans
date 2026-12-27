<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\ExamCatalog
 */
class ExamCatalogResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'financial_category' => $this->financial_category,
            'price_cash' => (float) $this->price_cash,
            'price_cash_bundle' => $this->price_cash_bundle !== null ? (float) $this->price_cash_bundle : null,
            'price_card' => (float) $this->price_card,
            'price_card_bundle' => $this->price_card_bundle !== null ? (float) $this->price_card_bundle : null,
            'active' => (bool) $this->active,
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
