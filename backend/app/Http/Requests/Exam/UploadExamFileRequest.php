<?php

namespace App\Http\Requests\Exam;

use App\Rules\SafeExamUploadFile;
use Illuminate\Foundation\Http\FormRequest;

class UploadExamFileRequest extends FormRequest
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
            'file' => ['required', 'file', 'mimes:pdf,jpg,jpeg,png', 'mimetypes:application/pdf,image/jpeg,image/png', 'max:10240', new SafeExamUploadFile],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
