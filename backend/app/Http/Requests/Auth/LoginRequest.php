<?php

namespace App\Http\Requests\Auth;

use Illuminate\Foundation\Http\FormRequest;

class LoginRequest extends FormRequest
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
            'identifier' => ['required_without:email', 'nullable', 'string', 'max:255'],
            'email' => ['required_without:identifier', 'nullable', 'string', 'max:255'],
            'password' => ['required', 'string', 'min:6', 'max:128'],
        ];
    }

    public function loginIdentifier(): string
    {
        $validated = $this->validated();

        return trim((string) ($validated['identifier'] ?? $validated['email'] ?? ''));
    }
}
