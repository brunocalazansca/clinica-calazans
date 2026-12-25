<?php

namespace App\Http\Requests\Schedule;

use Illuminate\Foundation\Http\FormRequest;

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
            'crm' => ['required', 'string', 'max:40', 'unique:doctors,crm'],
            'specialty' => ['required', 'string', 'max:150'],
            'active' => ['sometimes', 'boolean'],
        ];
    }
}
