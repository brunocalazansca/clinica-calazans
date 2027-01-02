<?php

namespace App\Http\Requests\Medication;

use App\Models\FinancialTransaction;
use App\Models\MedicationMovement;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreMedicationMovementRequest extends FormRequest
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
            'medication_id' => ['required', 'uuid', 'exists:medications,id'],
            'type' => ['required', Rule::in(MedicationMovement::TYPES)],
            'quantity' => ['required', 'integer', 'min:1', 'max:1000000'],
            'unit_price' => ['nullable', 'numeric', 'min:0', 'max:999999.99'],
            'movement_at' => ['nullable', 'date'],
            'batch_number' => ['nullable', 'string', 'max:80'],
            'expiration_date' => ['nullable', 'date'],
            'reason' => ['nullable', 'string', 'max:255'],
            'patient_id' => ['nullable', 'uuid', 'exists:patients,id'],
            'payment_method' => ['nullable', Rule::in(FinancialTransaction::PAYMENT_METHODS)],
        ];
    }
}
