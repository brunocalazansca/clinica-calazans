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
        'Ultrassonografia',
    ];

    protected $fillable = [
        'name',
        'financial_category',
        'price_cash',
        'price_cash_bundle',
        'price_card',
        'price_card_bundle',
        'active',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'price_cash' => 'float',
            'price_cash_bundle' => 'float',
            'price_card' => 'float',
            'price_card_bundle' => 'float',
            'active' => 'boolean',
        ];
    }

    /**
     * Computes the server-authoritative unit price for an exam:
     * - When selecting only 1 exam (`$selectedCount <= 1`), uses the higher value.
     * - When selecting 2 or more exams (`$selectedCount >= 2`), uses the lower bundle value if configured.
     */
    public function effectivePrice(string $paymentMethod, int $selectedCount = 1): float
    {
        $isCash = $paymentMethod === 'Dinheiro';
        $primary = $isCash ? (float) $this->price_cash : (float) $this->price_card;
        $bundle = $isCash
            ? ($this->price_cash_bundle !== null ? (float) $this->price_cash_bundle : null)
            : ($this->price_card_bundle !== null
                ? (float) $this->price_card_bundle
                : ($this->price_cash_bundle !== null ? (float) $this->price_cash_bundle : null));

        if ($bundle === null) {
            return $primary;
        }

        return $selectedCount >= 2 ? min($primary, $bundle) : max($primary, $bundle);
    }

    public function financialTransactions(): HasMany
    {
        return $this->hasMany(FinancialTransaction::class);
    }
}
