<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\HasMany;

class ExamCatalog extends Model
{
    use HasUuids;

    protected $table = 'exam_catalog';

    public const FINANCIAL_CATEGORIES = [
        'Laboratorial',
        'Clínico',
        'Imagem',
    ];

    protected $fillable = [
        'name',
        'financial_category',
        'price_cash',
        'price_card',
        'active',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'price_cash' => 'float',
            'price_card' => 'float',
            'active' => 'boolean',
        ];
    }

    public function financialTransactions(): HasMany
    {
        return $this->hasMany(FinancialTransaction::class);
    }
}
