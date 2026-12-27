<?php

namespace App\Http\Requests\DayOff;

use App\Models\EmployeeDayOff;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreDayOffRequest extends FormRequest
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
            'employee_id' => ['sometimes', 'nullable', 'uuid', 'exists:employees,id'],
            'off_date' => ['required', 'date'],
            'deduct_from_overtime' => ['sometimes', 'boolean'],
            'status' => ['sometimes', Rule::in(EmployeeDayOff::STATUSES)],
            'notes' => ['nullable', 'string', 'max:2000'],
        ];
    }
}
