<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;

class RegisterRequest extends FormRequest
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
            'name' => ['required', 'string', 'max:255'],
            'email' => ['required', 'email', 'max:255', 'unique:users,email'],
            'password' => ['required', 'string', 'min:6', 'max:128'],
            'cpf' => ['nullable', 'string', 'max:20', 'regex:/^\d{3}\.?\d{3}\.?\d{3}-?\d{2}$/'],
            'phone' => ['nullable', 'string', 'max:30', 'regex:/^[\d\s()+\-\.]{8,30}$/'],
        ];
    }
}
