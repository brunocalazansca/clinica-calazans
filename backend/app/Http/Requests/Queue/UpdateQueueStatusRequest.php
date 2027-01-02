<?php

namespace App\Http\Requests\Queue;

use App\Models\QueueEntry;
use App\Rules\SafeExamUploadFile;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateQueueStatusRequest extends FormRequest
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
            'status' => ['required', Rule::in(QueueEntry::STATUSES)],
            'priority' => ['sometimes', Rule::in(QueueEntry::PRIORITIES)],
            'notes' => ['nullable', 'string', 'max:1000'],
            'file' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'mimetypes:application/pdf,image/jpeg,image/png', 'max:10240', new SafeExamUploadFile],
            'exam_notes' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
