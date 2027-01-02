<?php

namespace App\Http\Requests\Review;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreDocumentReviewRequest extends FormRequest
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
            'reviewable_type' => ['required', 'string', Rule::in(['visit', 'clinical_visit', 'document', 'clinical_document'])],
            'reviewable_id' => ['required', 'uuid'],
            'reviewer_id' => ['nullable', 'integer', 'exists:users,id'],
            'comments' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
