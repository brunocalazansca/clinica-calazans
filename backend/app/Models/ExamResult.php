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

    public const STATUS_IN_ANALYSIS = 'Em análise';

    public const STATUS_DELIVERED = 'Entregue';

    public const STATUS_WAITING = 'Aguardando';

    public const STATUS_PERFORMED = 'Realizado';

    public const STATUS_AVAILABLE = 'Disponível';

    public const ACTIVE_CATEGORIES = [
        'Laboratorial',
        'Ultrassonografia',
        'Ultrassom',
        'Clínico',
    ];

    public const LEGACY_CATEGORIES = [
        'Endoscopia',
        'Colonoscopia',
    ];

    public const CATEGORIES = [
        'Laboratorial',
        'Clínico',
        'Ultrassonografia',
        'Ultrassom',
        'Endoscopia',
        'Colonoscopia',
    ];

    public const STATUSES = [
        self::STATUS_IN_ANALYSIS,
        self::STATUS_DELIVERED,
        self::STATUS_WAITING,
        self::STATUS_PERFORMED,
        self::STATUS_AVAILABLE,
    ];

    public const RELEASED_STATUSES = [
        self::STATUS_DELIVERED,
        self::STATUS_AVAILABLE,
    ];

    public const PORTAL_HIDDEN_STATUSES = [
        self::STATUS_IN_ANALYSIS,
        self::STATUS_WAITING,
    ];

    public static function isLaboratoryCategory(string $category): bool
    {
        return $category === 'Laboratorial';
    }

    public static function isUltrasoundCategory(string $category): bool
    {
        return in_array($category, ['Ultrassom', 'Ultrassonografia'], true);
    }

    public static function isLegacyDiscontinuedCategory(string $category): bool
    {
        return in_array($category, self::LEGACY_CATEGORIES, true);
    }

    /**
     * Canonical status when an exam is created WITHOUT an attached report file:
     * - Laboratorial -> "Em análise"
     * - Ultrassom / Ultrassonografia -> "Aguardando" (becomes "Realizado" after attendance confirmation)
     * - Clínico / legacy -> "Realizado"
     */
    public static function withoutFileStatusForCategory(string $category): string
    {
        if (self::isLaboratoryCategory($category)) {
            return self::STATUS_IN_ANALYSIS;
        }

        if (self::isUltrasoundCategory($category)) {
            return self::STATUS_WAITING;
        }

        return self::STATUS_PERFORMED;
    }

    /**
     * Canonical status when an exam HAS an attached report file:
     * - Laboratorial -> "Entregue"
     * - Ultrassom / Ultrassonografia / Clínico / legacy -> "Disponível"
     */
    public static function uploadedStatusForCategory(string $category): string
    {
        return self::isLaboratoryCategory($category)
            ? self::STATUS_DELIVERED
            : self::STATUS_AVAILABLE;
    }

    /**
     * @return list<string>
     */
    public static function allowedStatusesForCategory(string $category): array
    {
        if (self::isLaboratoryCategory($category)) {
            return [self::STATUS_IN_ANALYSIS, self::STATUS_DELIVERED];
        }

        if (self::isUltrasoundCategory($category)) {
            return [self::STATUS_WAITING, self::STATUS_PERFORMED, self::STATUS_AVAILABLE];
        }

        return [self::STATUS_PERFORMED, self::STATUS_AVAILABLE];
    }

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
