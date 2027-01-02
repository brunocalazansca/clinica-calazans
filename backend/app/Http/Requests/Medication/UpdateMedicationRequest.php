<?php

namespace App\Http\Requests\Medication;

use Illuminate\Foundation\Http\FormRequest;

class UpdateMedicationRequest extends FormRequest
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
        $hasInternalFlag = $this->has('is_internal_use');
        $isInternalUse = $this->boolean('is_internal_use');

        return [
            'name' => ['sometimes', 'required', 'string', 'max:255'],
            'description' => ['nullable', 'string', 'max:2000'],
            'unit' => ['sometimes', 'required', 'string', 'max:40'],
            'min_stock' => ['sometimes', 'integer', 'min:0', 'max:1000000'],
            'unit_price' => $hasInternalFlag && ! $isInternalUse
                ? ['sometimes', 'required', 'numeric', 'gt:0', 'max:999999.99']
                : ['sometimes', 'nullable', 'numeric', 'min:0', 'max:999999.99'],
            'active' => ['sometimes', 'boolean'],
            'is_internal_use' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'unit_price.required' => 'O preço unitário é obrigatório para itens destinados à venda.',
            'unit_price.gt' => 'O preço unitário deve ser maior que zero para itens destinados à venda.',
        ];
    }
}
