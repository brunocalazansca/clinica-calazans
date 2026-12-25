<?php

namespace App\Http\Requests\DayOff;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class DecideDayOffRequest extends FormRequest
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
            'status' => ['required', Rule::in(['Aprovado', 'Recusado'])],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
