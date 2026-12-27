<?php

namespace App\Http\Requests\Schedule;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreDoctorRequest extends FormRequest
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
            'user_id' => ['nullable', 'integer', 'exists:users,id'],
            'full_name' => ['required', 'string', 'max:255'],
            'email' => ['nullable', 'email', 'max:255'],
            'role' => ['sometimes', 'nullable', 'string', Rule::in(['recepcao', 'medico'])],
            'crm' => ['required', 'string', 'max:40', 'unique:doctors,crm'],
            'specialty' => ['required', 'string', 'max:150'],
            'active' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'crm.unique' => 'Já existe um médico cadastrado com este CRM.',
            'role.in' => 'O pré-cadastro aceita apenas os perfis Recepção ou Médico.',
        ];
    }
}
