<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class CashClosing extends Model
{
    use HasUuids;

    protected $fillable = [
        'closing_date',
        'closed_by_user_id',
        'closed_by_name',
        'system_total_cash',
        'system_total_card',
        'declared_cash',
        'declared_card',
        'total_laboratorial',
        'total_clinico',
        'total_imagem',
        'notes',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'closing_date' => 'date:Y-m-d',
            'system_total_cash' => 'float',
            'system_total_card' => 'float',
            'declared_cash' => 'float',
            'declared_card' => 'float',
            'total_laboratorial' => 'float',
            'total_clinico' => 'float',
            'total_imagem' => 'float',
        ];
    }

    public function closedBy(): BelongsTo
    {
        return $this->belongsTo(User::class, 'closed_by_user_id');
    }
}
