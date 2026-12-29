<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphMany;

class ClinicalDocument extends Model
{
    use HasUuids;

    public const TYPES = [
        'receituario',
        'receituario_controle_especial',
        'atestado',
        'atestado_comparecimento',
        'laudo',
        'encaminhamento',
        'solicitacao_exame',
    ];

    public const PRESCRIPTION_TYPES = [
        'receituario',
        'receituario_controle_especial',
    ];

    public const PRESCRIPTION_COPIES = [
        '1ª VIA - FARMÁCIA',
        '2ª VIA - PACIENTE',
    ];

    protected $fillable = [
        'visit_id',
        'patient_id',
        'doctor_id',
        'type',
        'title',
        'content',
        'pdf_settings',
        'issued_at',
        'created_by',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'pdf_settings' => 'array',
            'issued_at' => 'datetime',
        ];
    }

    public static function isPrescriptionType(?string $type): bool
    {
        return in_array($type, self::PRESCRIPTION_TYPES, true);
    }

    /**
     * Ensures prescription documents always expose 2-via defaults without mutating persisted records (RN-033).
     *
     * @param  array<string, mixed>|null  $rawSettings
     * @return array<string, mixed>
     */
    public static function normalizePdfSettingsForType(?string $type, ?array $rawSettings): array
    {
        $settings = is_array($rawSettings) ? $rawSettings : [];

        if (self::isPrescriptionType($type)) {
            $settings['include_second_via'] = true;
            $settings['copies'] = self::PRESCRIPTION_COPIES;
        }

        return $settings;
    }

    /**
     * @return array<string, mixed>
     */
    public function normalizedPdfSettings(): array
    {
        return self::normalizePdfSettingsForType($this->type, $this->pdf_settings);
    }

    public function visit(): BelongsTo
    {
        return $this->belongsTo(ClinicalVisit::class, 'visit_id');
    }

    public function patient(): BelongsTo
    {
        return $this->belongsTo(Patient::class);
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(Doctor::class);
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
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
            'type' => $this->type,
            'title' => $this->title,
            'content' => $this->content,
            'pdf_settings' => $this->pdf_settings,
            'issued_at' => $this->issued_at?->toIso8601String(),
        ];
    }
}
