<?php

namespace App\Http\Requests\SalaryAdvance;

use App\Models\SalaryAdvance;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreSalaryAdvanceRequest extends FormRequest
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
            'amount' => ['required', 'numeric', 'gt:0', 'max:999999.99'],
            'request_date' => ['sometimes', 'date'],
            'reason' => ['required', 'string', 'max:2000'],
            'status' => ['sometimes', Rule::in(SalaryAdvance::STATUSES)],
        ];
    }
}
