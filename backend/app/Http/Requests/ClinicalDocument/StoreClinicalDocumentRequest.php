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
            'pdf_settings.template' => ['nullable', 'string', 'max:60'],
            'pdf_settings.paper' => ['nullable', 'string', 'max:30'],
            'pdf_settings.show_header' => ['nullable', 'boolean'],
            'pdf_settings.show_signature' => ['nullable', 'boolean'],
            'pdf_settings.patient_address' => ['nullable', 'string', 'max:500'],
            'pdf_settings.attendance_date' => ['nullable', 'string', 'max:30'],
            'pdf_settings.attendance_time' => ['nullable', 'string', 'max:20'],
            'pdf_settings.rest_days' => ['nullable', 'integer', 'min:0', 'max:365'],
            'pdf_settings.rest_days_text' => ['nullable', 'string', 'max:120'],
            'pdf_settings.authorize_cid' => ['nullable', 'boolean'],
            'pdf_settings.cid_code' => ['nullable', 'string', 'max:30'],
            'pdf_settings.attendance_period' => ['nullable', 'string', 'max:120'],
            'pdf_settings.city_uf' => ['nullable', 'string', 'max:120'],
            'pdf_settings.include_second_via' => ['nullable', 'boolean'],
            'pdf_settings.second_via_layout' => ['nullable', Rule::in(['separate_pages', 'side_by_side'])],
            'pdf_settings.copies' => ['nullable', 'array'],
            'pdf_settings.copies.*' => ['string', 'max:60'],
            'pdf_settings.buyer_info' => ['nullable', 'array'],
            'pdf_settings.buyer_info.name' => ['nullable', 'string', 'max:255'],
            'pdf_settings.buyer_info.rg' => ['nullable', 'string', 'max:60'],
            'pdf_settings.buyer_info.address' => ['nullable', 'string', 'max:500'],
            'pdf_settings.buyer_info.city' => ['nullable', 'string', 'max:120'],
            'pdf_settings.buyer_info.uf' => ['nullable', 'string', 'max:5'],
            'pdf_settings.buyer_info.phone' => ['nullable', 'string', 'max:40'],
            'pdf_settings.medications' => ['nullable', 'array'],
            'pdf_settings.medications.*.name' => ['nullable', 'string', 'max:255'],
            'pdf_settings.medications.*.dosage' => ['nullable', 'string', 'max:255'],
            'pdf_settings.medications.*.period' => ['nullable', 'string', 'max:255'],
            'issued_at' => ['nullable', 'date'],
        ];
    }
}
