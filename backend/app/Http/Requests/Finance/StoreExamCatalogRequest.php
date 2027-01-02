<?php

namespace App\Http\Requests\Finance;

use App\Models\ExamCatalog;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreExamCatalogRequest extends FormRequest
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
            'name' => ['required', 'string', 'max:255'],
            'financial_category' => ['required', Rule::in(ExamCatalog::FINANCIAL_CATEGORIES)],
            'price_cash' => ['required', 'numeric', 'min:0', 'max:999999.99'],
            'price_cash_bundle' => ['nullable', 'numeric', 'min:0', 'max:999999.99'],
            'price_card' => ['required', 'numeric', 'min:0', 'max:999999.99'],
            'price_card_bundle' => ['nullable', 'numeric', 'min:0', 'max:999999.99'],
            'active' => ['sometimes', 'boolean'],
        ];
    }
}
