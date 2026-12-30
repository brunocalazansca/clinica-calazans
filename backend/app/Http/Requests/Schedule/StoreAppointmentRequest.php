<?php

namespace App\Http\Requests\Schedule;

use App\Models\Appointment;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreAppointmentRequest extends FormRequest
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
            'patient_id' => ['required', 'uuid', 'exists:patients,id'],
            'doctor_id' => ['required', 'uuid', 'exists:doctors,id'],
            'scheduled_date' => ['required', 'date'],
            'scheduled_time' => ['required', 'regex:/^\d{2}:\d{2}(:\d{2})?$/'],
            'exam_or_consult_type' => [
                'required',
                'string',
                'max:80',
                function (string $attribute, mixed $value, \Closure $fail): void {
                    $normalized = mb_strtolower(trim((string) $value));
                    if (in_array($normalized, ['endoscopia', 'colonoscopia'], true)) {
                        $fail('A clínica não agenda Endoscopia ou Colonoscopia. Utilize Encaminhamento em Documentos Clínicos.');
                    }
                },
            ],
            'status' => ['sometimes', Rule::in(Appointment::STATUSES)],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
