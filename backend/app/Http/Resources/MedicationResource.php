<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\Medication
 */
class MedicationResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'name' => $this->name,
            'description' => $this->description,
            'unit' => $this->unit,
            'current_stock' => (int) $this->current_stock,
            'min_stock' => (int) $this->min_stock,
            'unit_price' => round((float) $this->unit_price, 2),
            'stock_value' => round((int) $this->current_stock * (float) $this->unit_price, 2),
            'stock_status' => $this->stockStatus(),
            'active' => (bool) $this->active,
            'is_internal_use' => (bool) $this->is_internal_use,
            'created_at' => $this->created_at?->toIso8601String(),
            'updated_at' => $this->updated_at?->toIso8601String(),
        ];
    }
}
