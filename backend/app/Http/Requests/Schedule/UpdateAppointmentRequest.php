<?php

namespace App\Http\Requests\Schedule;

use App\Models\Appointment;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateAppointmentRequest extends FormRequest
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
            'patient_id' => ['sometimes', 'uuid', 'exists:patients,id'],
            'doctor_id' => ['sometimes', 'uuid', 'exists:doctors,id'],
            'scheduled_date' => ['sometimes', 'date'],
            'scheduled_time' => ['sometimes', 'regex:/^\d{2}:\d{2}(:\d{2})?$/'],
            'exam_or_consult_type' => ['sometimes', 'string', 'max:80'],
            'status' => ['sometimes', Rule::in(Appointment::STATUSES)],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
