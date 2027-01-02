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
            'chief_complaint' => ['nullable', 'string', 'max:2000'],
            'anamnesis' => ['nullable', 'string', 'max:20000'],
            'physical_exam' => ['nullable', 'string', 'max:20000'],
            'diagnosis' => ['nullable', 'string', 'max:20000'],
            'conduct' => ['nullable', 'string', 'max:20000'],
            'status' => ['sometimes', Rule::in(ClinicalVisit::STATUSES)],
        ];
    }
}
