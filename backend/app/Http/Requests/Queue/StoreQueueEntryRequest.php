<?php

namespace App\Http\Requests\Queue;

use App\Models\QueueEntry;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreQueueEntryRequest extends FormRequest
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
            'appointment_id' => ['nullable', 'uuid', 'exists:appointments,id'],
            'service_type' => ['required', Rule::in(QueueEntry::SERVICE_TYPES)],
            'priority' => ['sometimes', Rule::in(QueueEntry::PRIORITIES)],
            'notes' => ['nullable', 'string', 'max:1000'],
        ];
    }
}
