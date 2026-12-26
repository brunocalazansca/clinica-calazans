<?php

namespace App\Http\Requests\ClinicalProtocol;

use App\Models\ClinicalProtocol;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateClinicalProtocolRequest extends FormRequest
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
            'title' => ['sometimes', 'string', 'max:255'],
            'category' => ['sometimes', Rule::in(ClinicalProtocol::CATEGORIES)],
            'specialty' => ['nullable', 'string', 'max:120'],
            'content_template' => ['sometimes', 'string'],
            'active' => ['sometimes', 'boolean'],
        ];
    }
}
