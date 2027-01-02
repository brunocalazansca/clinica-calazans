<?php

namespace App\Http\Requests\Patient;

use Illuminate\Foundation\Http\FormRequest;

class StorePatientRequest extends FormRequest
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
            'full_name' => ['required', 'string', 'max:255'],
            'cpf' => ['required', 'string', 'max:20', 'regex:/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/', 'unique:patients,cpf'],
            'birth_date' => ['required', 'date'],
            'phone' => ['required', 'string', 'max:30', 'regex:/^[\d\s()+\-\.]{8,30}$/'],
            'email' => ['nullable', 'email', 'max:255'],
        ];
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'cpf.unique' => 'Já existe um paciente cadastrado com este CPF.',
            'birth_date.required' => 'A data de nascimento é obrigatória para cadastrar o paciente.',
            'phone.required' => 'O telefone para contato é obrigatório para cadastrar o paciente.',
        ];
    }
}
