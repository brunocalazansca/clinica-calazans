<?php

namespace App\Http\Requests\ClinicalProtocol;

use App\Models\ClinicalProtocol;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreClinicalProtocolRequest extends FormRequest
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
            'title' => ['required', 'string', 'max:255'],
            'category' => ['required', Rule::in(ClinicalProtocol::CATEGORIES)],
            'specialty' => ['nullable', 'string', 'max:120'],
            'content_template' => ['required', 'string'],
            'active' => ['sometimes', 'boolean'],
        ];
    }
}
