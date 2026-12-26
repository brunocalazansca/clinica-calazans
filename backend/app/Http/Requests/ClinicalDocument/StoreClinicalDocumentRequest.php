<?php

namespace App\Http\Requests\ClinicalDocument;

use App\Models\ClinicalDocument;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreClinicalDocumentRequest extends FormRequest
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
            'visit_id' => ['nullable', 'uuid', 'exists:clinical_visits,id'],
            'patient_id' => ['required', 'uuid', 'exists:patients,id'],
            'doctor_id' => ['required', 'uuid', 'exists:doctors,id'],
            'protocol_id' => ['nullable', 'uuid', 'exists:clinical_protocols,id'],
            'type' => ['required', Rule::in(ClinicalDocument::TYPES)],
            'title' => ['nullable', 'string', 'max:255'],
            'content' => ['nullable', 'string'],
            'pdf_settings' => ['nullable', 'array'],
            'issued_at' => ['nullable', 'date'],
        ];
    }
}
