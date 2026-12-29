<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\HasOne;

class ExamResult extends Model
{
    use HasUuids;

    public const CLINICAL_FIXED_PRICE = 150.00;

    public const CATEGORIES = [
        'Laboratorial',
        'Clínico',
        'Ultrassonografia',
        'Ultrassom',
        'Endoscopia',
        'Colonoscopia',
    ];

    public const STATUSES = [
        'Em análise',
        'Disponível',
        'Entregue',
    ];

    protected $fillable = [
        'patient_id',
        'doctor_id',
        'uploaded_by',
        'category',
        'title',
        'exam_date',
        'file_path',
        'status',
        'notes',
        'released_at',
        'delivered_at',
        'viewed_at',
        'downloaded_at',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'exam_date' => 'date:Y-m-d',
            'released_at' => 'datetime',
            'delivered_at' => 'datetime',
            'viewed_at' => 'datetime',
            'downloaded_at' => 'datetime',
        ];
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(Doctor::class);
    }

    public function uploader(): BelongsTo
    {
        return $this->belongsTo(User::class, 'uploaded_by');
    }

    public function queueEntry(): HasOne
    {
        return $this->hasOne(QueueEntry::class, 'exam_result_id');
    }

    public function financialTransactions(): HasMany
    {
        return $this->hasMany(FinancialTransaction::class, 'exam_result_id');
    }
}
