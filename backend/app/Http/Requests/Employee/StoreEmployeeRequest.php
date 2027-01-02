<?php

namespace App\Http\Requests\Employee;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreEmployeeRequest extends FormRequest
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
            'user_id' => ['nullable', 'integer', 'exists:users,id', 'unique:employees,user_id'],
            'full_name' => ['required', 'string', 'max:255'],
            'cpf' => ['required', 'string', 'max:20', 'regex:/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/', 'unique:employees,cpf'],
            'email' => ['required_without:user_id', 'nullable', 'email', 'max:255'],
            'phone' => ['required_without:user_id', 'nullable', 'string', 'max:30', 'regex:/^[\d\s()+\-\.]{8,30}$/'],
            'quick_pin' => ['required_without:user_id', 'nullable', 'regex:/^\d{4,6}$/'],
            'password' => ['required_without:user_id', 'nullable', 'string', 'min:6', 'max:100', 'confirmed'],
            'role' => ['sometimes', 'nullable', 'string', Rule::in(['recepcao'])],
            'job_title' => ['sometimes', 'string', 'max:120'],
            'department' => ['sometimes', 'string', 'max:120'],
            'base_salary' => ['required', 'numeric', 'min:0', 'max:999999.99'],
            'daily_hours_target' => ['sometimes', 'integer', 'min:1', 'max:24'],
            'expected_lunch_out' => ['required', 'regex:/^\d{2}:\d{2}(:\d{2})?$/'],
            'expected_clock_out' => ['required', 'regex:/^\d{2}:\d{2}(:\d{2})?$/'],
            'hire_date' => ['required', 'date'],
            'active' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'cpf.unique' => 'Já existe um funcionário cadastrado com este CPF.',
            'email.required_without' => 'O e-mail de acesso é obrigatório para cadastrar o funcionário.',
            'email.email' => 'Informe um e-mail de acesso válido.',
            'phone.required_without' => 'O telefone / WhatsApp é obrigatório para cadastrar o funcionário.',
            'quick_pin.required_without' => 'O PIN rápido é obrigatório para cadastrar o funcionário.',
            'quick_pin.regex' => 'O PIN rápido deve conter de 4 a 6 dígitos numéricos.',
            'password.required_without' => 'A senha de acesso é obrigatória para cadastrar o funcionário.',
            'password.min' => 'A senha deve conter no mínimo 6 caracteres.',
            'password.confirmed' => 'A confirmação de senha não confere.',
            'role.in' => 'O cadastro aceita apenas os perfis Técnico(a) de Laboratório ou Médico.',
        ];
    }
}
