<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Medication extends Model
{
    use HasUuids;

    protected $fillable = [
        'name',
        'description',
        'unit',
        'current_stock',
        'min_stock',
        'unit_price',
        'active',
        'is_internal_use',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'current_stock' => 'integer',
            'min_stock' => 'integer',
            'unit_price' => 'float',
            'active' => 'boolean',
            'is_internal_use' => 'boolean',
        ];
    }

    public function movements(): HasMany
    {
        return $this->hasMany(MedicationMovement::class);
    }

    public function stockStatus(): string
    {
        if ($this->current_stock <= 0) {
            return 'zerado';
        }

        if ($this->current_stock <= $this->min_stock) {
            return 'baixo';
        }

        return 'normal';
    }
}
