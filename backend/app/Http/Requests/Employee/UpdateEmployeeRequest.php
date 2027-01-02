<?php

namespace App\Http\Requests\Employee;

use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateEmployeeRequest extends FormRequest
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
        $id = $this->route('employee');

        return [
            'user_id' => ['nullable', 'integer', 'exists:users,id', Rule::unique('employees', 'user_id')->ignore($id)],
            'full_name' => ['sometimes', 'required', 'string', 'max:255'],
            'cpf' => ['sometimes', 'required', 'string', 'max:20', 'regex:/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/', Rule::unique('employees', 'cpf')->ignore($id)],
            'email' => ['sometimes', 'required', 'email', 'max:255'],
            'job_title' => ['sometimes', 'required', 'string', 'max:120'],
            'department' => ['sometimes', 'string', 'max:120'],
            'base_salary' => ['sometimes', 'numeric', 'min:0', 'max:999999.99'],
            'daily_hours_target' => ['sometimes', 'integer', 'min:1', 'max:24'],
            'expected_lunch_out' => ['sometimes', 'regex:/^\d{2}:\d{2}(:\d{2})?$/'],
            'expected_clock_out' => ['sometimes', 'regex:/^\d{2}:\d{2}(:\d{2})?$/'],
            'hire_date' => ['sometimes', 'date'],
            'active' => ['sometimes', 'boolean'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'cpf.unique' => 'Já existe um técnico cadastrado com este CPF.',
            'email.required' => 'O e-mail de acesso é obrigatório.',
            'email.email' => 'Informe um e-mail de acesso válido.',
        ];
    }
}
