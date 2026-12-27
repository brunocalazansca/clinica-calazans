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
            'cpf' => ['required', 'string', 'max:20', 'unique:employees,cpf'],
            'email' => ['nullable', 'email', 'max:255'],
            'role' => ['sometimes', 'nullable', 'string', Rule::in(['recepcao', 'medico'])],
            'job_title' => ['sometimes', 'string', 'max:120'],
            'department' => ['sometimes', 'string', 'max:120'],
            'base_salary' => ['required', 'numeric', 'min:0'],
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
            'role.in' => 'O pré-cadastro aceita apenas os perfis Recepção ou Médico.',
        ];
    }
}
