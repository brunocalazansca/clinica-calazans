<?php

namespace App\Http\Requests\Exam;

use App\Models\ExamResult;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateExamResultRequest extends FormRequest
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
            'doctor_id' => ['nullable', 'uuid', 'exists:doctors,id'],
            'category' => ['sometimes', Rule::in(ExamResult::CATEGORIES)],
            'title' => ['sometimes', 'string', 'max:2000'],
            'exam_date' => ['sometimes', 'date'],
            'status' => ['sometimes', Rule::in(ExamResult::STATUSES)],
            'notes' => ['nullable', 'string', 'max:2000'],
            'file' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'max:20480'],
        ];
    }
}
