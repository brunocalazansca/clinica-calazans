<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasOne;

class QueueEntry extends Model
{
    use HasUuids;

    public const ACTIVE_SERVICE_TYPES = [
        'consulta',
        'clinico',
        'ultrassom',
        'laboratorial',
    ];

    public const LEGACY_SERVICE_TYPES = [
        'endoscopia',
        'colonoscopia',
    ];

    public const SERVICE_TYPES = [
        'consulta',
        'clinico',
        'ultrassom',
        'laboratorial',
    ];

    public const PRIORITIES = [
        'normal',
        'prioritario',
        'urgente',
    ];

    public const STATUSES = [
        'aguardando',
        'chamado',
        'em_atendimento',
        'finalizado',
        'ausente',
    ];

    protected $fillable = [
        'patient_id',
        'doctor_id',
        'appointment_id',
        'exam_result_id',
        'service_type',
        'priority',
        'status',
        'called_at',
        'started_at',
        'finished_at',
        'notes',
        'created_by',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'called_at' => 'datetime',
            'started_at' => 'datetime',
            'finished_at' => 'datetime',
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

    public function appointment(): BelongsTo
    {
        return $this->belongsTo(Appointment::class);
    }

    public function examResult(): BelongsTo
    {
        return $this->belongsTo(ExamResult::class, 'exam_result_id');
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }

    public function clinicalVisit(): HasOne
    {
        return $this->hasOne(ClinicalVisit::class, 'queue_entry_id');
    }
}
