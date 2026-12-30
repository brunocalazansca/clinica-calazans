<?php

namespace App\Http\Requests\Schedule;

use Illuminate\Foundation\Http\FormRequest;

class StoreDoctorScheduleRequest extends FormRequest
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
            'doctor_id' => ['required', 'uuid', 'exists:doctors,id'],
            'day_of_week' => ['nullable', 'integer', 'between:0,6'],
            'specific_date' => ['nullable', 'date'],
            'start_time' => ['required', 'regex:/^\d{2}:\d{2}(:\d{2})?$/'],
            'end_time' => ['required', 'regex:/^\d{2}:\d{2}(:\d{2})?$/'],
            'service_type' => [
                'required',
                'string',
                'max:80',
                function (string $attribute, mixed $value, \Closure $fail): void {
                    $normalized = mb_strtolower(trim((string) $value));
                    if (in_array($normalized, ['endoscopia', 'colonoscopia'], true)) {
                        $fail('A clínica não oferece horários de Endoscopia ou Colonoscopia.');
                    }
                },
            ],
            'has_ultrasound' => ['sometimes', 'boolean'],
            'slot_duration_minutes' => ['sometimes', 'integer', 'min:5', 'max:240'],
            'active' => ['sometimes', 'boolean'],
        ];
    }
}
