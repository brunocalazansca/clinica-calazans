<?php

namespace App\Http\Requests\Exam;

use App\Models\ExamResult;
use App\Models\QueueEntry;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreExamResultRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        if ($this->has('send_to_queue') && is_string($this->input('send_to_queue'))) {
            $parsed = filter_var($this->input('send_to_queue'), FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
            if ($parsed !== null) {
                $this->merge(['send_to_queue' => $parsed]);
            }
        }

        if ($this->input('category') === 'Clínico' && trim((string) $this->input('title', '')) === '') {
            $this->merge(['title' => 'Exame Clínico']);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'patient_id' => ['required', 'uuid', 'exists:patients,id'],
            'doctor_id' => ['nullable', 'uuid', 'exists:doctors,id'],
            'category' => ['required', Rule::in(ExamResult::CATEGORIES)],
            'title' => ['required', 'string', 'max:2000'],
            'exam_date' => ['nullable', 'date'],
            'status' => ['sometimes', Rule::in(ExamResult::STATUSES)],
            'notes' => ['nullable', 'string', 'max:2000'],
            'file' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'max:20480'],
            'send_to_queue' => ['sometimes', 'boolean'],
            'queue_priority' => ['sometimes', 'nullable', Rule::in(QueueEntry::PRIORITIES)],
        ];
    }
}
