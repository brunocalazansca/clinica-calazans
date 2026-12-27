<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;

class CompleteRegistrationRequest extends FormRequest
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
        $isActivationLink = $this->filled('token');
        $isAuthenticated = ! $isActivationLink && $this->user('sanctum') !== null;

        $rules = [
            'cpf' => ['required', 'string', 'min:11', 'max:20'],
            'phone' => ['required', 'string', 'min:8', 'max:30'],
            'quick_pin' => ['required', 'regex:/^\d{4,6}$/'],
        ];

        if (! $isAuthenticated) {
            $rules['email'] = ['required', 'email', 'max:255'];
            $rules['token'] = ['required', 'string', 'min:16'];
            $rules['password'] = ['required', 'string', 'min:6', 'confirmed'];
        }

        return $rules;
    }

    /**
     * @return array<string, string>
     */
    public function messages(): array
    {
        return [
            'quick_pin.regex' => 'O PIN rápido deve conter de 4 a 6 dígitos numéricos.',
            'password.confirmed' => 'A confirmação de senha não confere.',
        ];
    }
}
