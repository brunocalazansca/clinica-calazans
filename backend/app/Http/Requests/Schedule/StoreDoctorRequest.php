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
            'email' => ['required_without:user_id', 'nullable', 'email', 'max:255'],
            'cpf' => ['required_without:user_id', 'nullable', 'string', 'max:20', 'regex:/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/'],
            'phone' => ['required_without:user_id', 'nullable', 'string', 'max:30', 'regex:/^[\d\s()+\-\.]{8,30}$/'],
            'quick_pin' => ['required_without:user_id', 'nullable', 'regex:/^\d{4,6}$/'],
            'password' => ['required_without:user_id', 'nullable', 'string', 'min:6', 'max:100', 'confirmed'],
            'role' => ['sometimes', 'nullable', 'string', Rule::in(['medico'])],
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
            'email.required_without' => 'O e-mail de acesso é obrigatório para cadastrar o médico.',
            'email.email' => 'Informe um e-mail de acesso válido.',
            'cpf.required_without' => 'O CPF é obrigatório para cadastrar o médico.',
            'phone.required_without' => 'O telefone / WhatsApp é obrigatório para cadastrar o médico.',
            'quick_pin.required_without' => 'O PIN rápido é obrigatório para cadastrar o médico.',
            'quick_pin.regex' => 'O PIN rápido deve conter de 4 a 6 dígitos numéricos.',
            'password.required_without' => 'A senha de acesso é obrigatória para cadastrar o médico.',
            'password.min' => 'A senha deve conter no mínimo 6 caracteres.',
            'password.confirmed' => 'A confirmação de senha não confere.',
            'crm.unique' => 'Já existe um médico cadastrado com este CRM.',
            'role.in' => 'O cadastro aceita apenas os perfis Técnico(a) de Laboratório ou Médico.',
        ];
    }
}
