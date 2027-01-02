<?php

namespace App\Http\Requests\Exam;

use App\Models\ExamResult;
use App\Models\FinancialTransaction;
use App\Models\QueueEntry;
use App\Rules\SafeExamUploadFile;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;
use Illuminate\Validation\Validator;

class StoreExamResultRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    protected function prepareForValidation(): void
    {
        $merges = [];

        if ($this->has('send_to_queue') && is_string($this->input('send_to_queue'))) {
            $parsed = filter_var($this->input('send_to_queue'), FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
            if ($parsed !== null) {
                $merges['send_to_queue'] = $parsed;
            }
        }

        if ($this->has('register_in_cash')) {
            if (is_string($this->input('register_in_cash'))) {
                $parsed = filter_var($this->input('register_in_cash'), FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
                if ($parsed !== null) {
                    $merges['register_in_cash'] = $parsed;
                }
            }
        } else {
            $merges['register_in_cash'] = true;
        }

        // Normalize and deduplicate catalog IDs (supporting both single `exam_catalog_id` and array `exam_catalog_ids`)
        $rawIds = [];
        $singleId = $this->input('exam_catalog_id');
        if (is_string($singleId) && trim($singleId) !== '') {
            $rawIds[] = trim($singleId);
        }
        $multiIds = $this->input('exam_catalog_ids');
        if (is_array($multiIds)) {
            foreach ($multiIds as $id) {
                if (is_string($id) && trim($id) !== '') {
                    $rawIds[] = trim($id);
                }
            }
        }
        if ($rawIds !== []) {
            $merges['exam_catalog_ids'] = array_values(array_unique($rawIds));
        }

        if ($this->input('category') === 'Clínico' && trim((string) $this->input('title', '')) === '') {
            $merges['title'] = 'Exame Clínico';
        }

        if ($merges !== []) {
            $this->merge($merges);
        }
    }

    /**
     * @return array<string, mixed>
     */
    public function rules(): array
    {
        return [
            'patient_id' => ['required', 'uuid', 'exists:patients,id'],
            'doctor_id' => ['nullable', 'uuid', 'exists:doctors,id'],
            'category' => ['required', Rule::in(ExamResult::ACTIVE_CATEGORIES)],
            'title' => ['required', 'string', 'max:2000'],
            'exam_date' => ['nullable', 'date'],
            'status' => ['sometimes', Rule::in(ExamResult::STATUSES)],
            'notes' => ['nullable', 'string', 'max:2000'],
            'file' => ['nullable', 'file', 'mimes:pdf,jpg,jpeg,png', 'mimetypes:application/pdf,image/jpeg,image/png', 'max:10240', new SafeExamUploadFile],
            'send_to_queue' => ['sometimes', 'boolean'],
            'queue_priority' => ['sometimes', 'nullable', Rule::in(QueueEntry::PRIORITIES)],
            'register_in_cash' => ['sometimes', 'boolean'],
            'payment_method' => ['sometimes', 'nullable', Rule::in(FinancialTransaction::PAYMENT_METHODS)],
            'transaction_date' => ['sometimes', 'nullable', 'date'],
            'exam_catalog_id' => ['nullable', 'uuid', Rule::exists('exam_catalog', 'id')->where('active', true)],
            'exam_catalog_ids' => ['nullable', 'array', 'max:50'],
            'exam_catalog_ids.*' => ['uuid', Rule::exists('exam_catalog', 'id')->where('active', true)],
        ];
    }

    /**
     * @return array<int, callable(Validator): void>
     */
    public function after(): array
    {
        return [
            function (Validator $validator): void {
                $registerInCash = filter_var($this->input('register_in_cash', true), FILTER_VALIDATE_BOOLEAN);
                $category = (string) $this->input('category', '');
                $catalogIds = $this->input('exam_catalog_ids');
                $hasCatalog = is_array($catalogIds) && count($catalogIds) > 0;

                if ($registerInCash && $category !== 'Clínico' && ! $hasCatalog) {
                    $validator->errors()->add(
                        'exam_catalog_ids',
                        'Selecione ao menos um exame ativo do catálogo para lançamento no caixa.',
                    );
                }
            },
        ];
    }
}
