<?php

namespace App\Http\Requests\Patient;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdatePatientRequest extends FormRequest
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
        $id = $this->route('patient');

        return [
            'full_name' => ['sometimes', 'required', 'string', 'max:255'],
            'cpf' => ['sometimes', 'required', 'string', 'max:20', 'regex:/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/', Rule::unique('patients', 'cpf')->ignore($id)],
            'birth_date' => ['sometimes', 'required', 'date'],
            'phone' => ['sometimes', 'required', 'string', 'max:30', 'regex:/^[\d\s()+\-\.]{8,30}$/'],
            'email' => ['nullable', 'email', 'max:255'],
        ];
    }
}
