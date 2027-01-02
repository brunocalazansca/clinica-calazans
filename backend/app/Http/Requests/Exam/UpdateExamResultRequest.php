<?php

namespace App\Http\Requests\Exam;

use App\Models\ExamResult;
use App\Rules\SafeExamUploadFile;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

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
            'category' => ['sometimes', 'string', Rule::in(ExamResult::CATEGORIES)],
            'title' => ['sometimes', 'string', 'max:2000'],
            'exam_date' => ['sometimes', 'date'],
            'status' => ['sometimes', Rule::in(ExamResult::STATUSES)],
            'notes' => ['nullable', 'string', 'max:2000'],
            'file' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'mimetypes:application/pdf,image/jpeg,image/png', 'max:10240', new SafeExamUploadFile],
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                if (! $this->filled('category')) {
                    return;
                }

                $requestedCategory = (string) $this->input('category');
                if (! ExamResult::isLegacyDiscontinuedCategory($requestedCategory)) {
                    return;
                }

                $examParam = $this->route('exam');
                $existing = $examParam instanceof ExamResult
                    ? $examParam
                    : (is_string($examParam) ? ExamResult::find($examParam) : null);

                // Allow editing other fields on an already-legacy row if category wasn't changed,
                // but block switching any record to Endoscopia/Colonoscopia.
                if ($existing === null || $existing->category !== $requestedCategory) {
                    $validator->errors()->add(
                        'category',
                        'A clínica não realiza novos cadastros de Endoscopia ou Colonoscopia. Utilize Encaminhamento em Documentos Clínicos.',
                    );
                }
            },
        ];
    }
}
