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
            'exam_or_consult_type' => [
                'sometimes',
                'string',
                'max:80',
                function (string $attribute, mixed $value, \Closure $fail): void {
                    $normalized = mb_strtolower(trim((string) $value));
                    if (! in_array($normalized, ['endoscopia', 'colonoscopia'], true)) {
                        return;
                    }
                    $param = $this->route('appointment');
                    $existing = $param instanceof Appointment
                        ? $param
                        : (is_string($param) ? Appointment::find($param) : null);
                    if ($existing === null || mb_strtolower(trim((string) $existing->exam_or_consult_type)) !== $normalized) {
                        $fail('A clínica não agenda Endoscopia ou Colonoscopia. Utilize Encaminhamento em Documentos Clínicos.');
                    }
                },
            ],
            'status' => ['sometimes', Rule::in(Appointment::STATUSES)],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
