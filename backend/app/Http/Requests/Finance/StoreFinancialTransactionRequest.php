<?php

namespace App\Http\Requests\Finance;

use App\Models\FinancialTransaction;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreFinancialTransactionRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    /**
     * Notice: `amount` and `financial_category` are intentionally excluded;
     * the Service resolves both strictly from `exam_catalog`.
     *
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'patient_id' => ['required', 'uuid', 'exists:patients,id'],
            'exam_catalog_id' => ['required_without:exam_catalog_ids', 'nullable', 'uuid', 'exists:exam_catalog,id'],
            'exam_catalog_ids' => ['required_without:exam_catalog_id', 'nullable', 'array', 'min:1', 'max:50'],
            'exam_catalog_ids.*' => ['uuid', 'exists:exam_catalog,id'],
            'payment_method' => ['required', Rule::in(FinancialTransaction::PAYMENT_METHODS)],
            'transaction_date' => ['sometimes', 'date'],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
