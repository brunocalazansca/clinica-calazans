<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\Relations\MorphMany;

class ClinicalVisit extends Model
{
    use HasUuids;

    public const STATUSES = [
        'rascunho',
        'finalizado',
        'em_revisao',
    ];

    protected $fillable = [
        'patient_id',
        'doctor_id',
        'queue_entry_id',
        'visit_date',
        'chief_complaint',
        'anamnesis',
        'physical_exam',
        'diagnosis',
        'conduct',
        'status',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'visit_date' => 'date:Y-m-d',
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

    public function queueEntry(): BelongsTo
    {
        return $this->belongsTo(QueueEntry::class);
    }

    public function documents(): HasMany
    {
        return $this->hasMany(ClinicalDocument::class, 'visit_id');
    }

    public function reviews(): MorphMany
    {
        return $this->morphMany(DocumentReview::class, 'reviewable');
    }

    public function corrections(): MorphMany
    {
        return $this->morphMany(RecordCorrection::class, 'correctable');
    }

    /**
     * @return array<string, mixed>
     */
    public function toAuditSnapshot(): array
    {
        return [
            'visit_date' => $this->visit_date?->toDateString(),
            'chief_complaint' => $this->chief_complaint,
            'anamnesis' => $this->anamnesis,
            'physical_exam' => $this->physical_exam,
            'diagnosis' => $this->diagnosis,
            'conduct' => $this->conduct,
            'status' => $this->status,
        ];
    }
}
