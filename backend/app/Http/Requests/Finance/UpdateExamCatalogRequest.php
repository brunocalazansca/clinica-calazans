<?php

namespace App\Http\Requests\Finance;

use App\Models\ExamCatalog;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateExamCatalogRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'financial_category' => ['sometimes', Rule::in(ExamCatalog::FINANCIAL_CATEGORIES)],
            'price_cash' => ['sometimes', 'numeric', 'min:0', 'max:999999.99'],
            'price_cash_bundle' => ['nullable', 'numeric', 'min:0', 'max:999999.99'],
            'price_card' => ['sometimes', 'numeric', 'min:0', 'max:999999.99'],
            'price_card_bundle' => ['nullable', 'numeric', 'min:0', 'max:999999.99'],
            'active' => ['sometimes', 'boolean'],
        ];
    }
}
