<?php

namespace App\Http\Requests\Review;

use App\Models\DocumentReview;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class DecideDocumentReviewRequest extends FormRequest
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
            'status' => ['required', Rule::in(DocumentReview::STATUSES)],
            'comments' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
