<?php

namespace App\Http\Requests\Schedule;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateDoctorRequest extends FormRequest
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
        $id = $this->route('doctor');

        return [
            'user_id' => ['nullable', 'integer', 'exists:users,id'],
            'full_name' => ['sometimes', 'required', 'string', 'max:255'],
            'email' => ['sometimes', 'required', 'email', 'max:255'],
            'crm' => ['sometimes', 'required', 'string', 'max:40', Rule::unique('doctors', 'crm')->ignore($id)],
            'specialty' => ['sometimes', 'required', 'string', 'max:150'],
            'active' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'email.required' => 'O e-mail de acesso é obrigatório.',
            'email.email' => 'Informe um e-mail de acesso válido.',
            'crm.unique' => 'Já existe um médico cadastrado com este CRM.',
        ];
    }
}
