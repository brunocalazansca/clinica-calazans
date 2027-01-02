<?php

namespace App\Rules;

use App\Services\ExamFileSecurityService;
use Closure;
use Illuminate\Contracts\Validation\ValidationRule;
use Illuminate\Http\UploadedFile;

class SafeExamUploadFile implements ValidationRule
{
    public function validate(string $attribute, mixed $value, Closure $fail): void
    {
        if ($value === null) {
            return;
        }

        if (! $value instanceof UploadedFile) {
            $fail('Arquivo inválido.');

            return;
        }

        $violation = app(ExamFileSecurityService::class)->findViolation($value);
        if ($violation !== null) {
            $fail($violation);
        }
    }
}
