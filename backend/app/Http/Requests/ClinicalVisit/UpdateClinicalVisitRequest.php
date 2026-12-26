<?php

namespace App\Http\Requests\ClinicalVisit;

use App\Models\ClinicalVisit;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateClinicalVisitRequest extends FormRequest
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
            'visit_date' => ['sometimes', 'date'],
            'chief_complaint' => ['nullable', 'string'],
            'anamnesis' => ['nullable', 'string'],
            'physical_exam' => ['nullable', 'string'],
            'diagnosis' => ['nullable', 'string'],
            'conduct' => ['nullable', 'string'],
            'status' => ['sometimes', Rule::in(ClinicalVisit::STATUSES)],
        ];
    }
}
