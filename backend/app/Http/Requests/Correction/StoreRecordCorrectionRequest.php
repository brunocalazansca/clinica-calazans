<?php

namespace App\Http\Requests\Correction;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreRecordCorrectionRequest extends FormRequest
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
            'correctable_type' => ['required', 'string', Rule::in(['visit', 'clinical_visit', 'document', 'clinical_document'])],
            'correctable_id' => ['required', 'uuid'],
            'reason' => ['required', 'string', 'min:5', 'max:2000'],
            'changes' => ['required_without:new_snapshot', 'array', 'max:15'],
            'new_snapshot' => ['required_without:changes', 'array', 'max:15'],
            'apply_immediately' => ['sometimes', 'boolean'],
        ];
    }
}
