<?php

namespace App\Http\Requests\Correction;

use Illuminate\Foundation\Http\FormRequest;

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
            'correctable_type' => ['required', 'string'],
            'correctable_id' => ['required', 'uuid'],
            'reason' => ['required', 'string', 'min:5', 'max:2000'],
            'changes' => ['required_without:new_snapshot', 'array'],
            'new_snapshot' => ['required_without:changes', 'array'],
            'apply_immediately' => ['sometimes', 'boolean'],
        ];
    }
}
