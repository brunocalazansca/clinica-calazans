<?php

namespace App\Http\Requests\SalaryAdvance;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class DecideSalaryAdvanceRequest extends FormRequest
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
            'status' => ['required', Rule::in(['Aprovado', 'Recusado', 'Descontado na Folha'])],
        ];
    }
}
