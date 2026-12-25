<?php

namespace App\Http\Requests\TimeTracking;

use App\Services\TimeTrackingService;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class PunchClockRequest extends FormRequest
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
            'kind' => ['required', Rule::in(TimeTrackingService::PUNCH_SEQUENCE)],
        ];
    }
}
