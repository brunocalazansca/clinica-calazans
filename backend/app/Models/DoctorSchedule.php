<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class DoctorSchedule extends Model
{
    use HasUuids;

    protected $fillable = [
        'doctor_id',
        'day_of_week',
        'specific_date',
        'start_time',
        'end_time',
        'service_type',
        'has_ultrasound',
        'slot_duration_minutes',
        'active',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'day_of_week' => 'integer',
            'specific_date' => 'date:Y-m-d',
            'has_ultrasound' => 'boolean',
            'slot_duration_minutes' => 'integer',
            'active' => 'boolean',
        ];
    }

    public function doctor(): BelongsTo
    {
        return $this->belongsTo(Doctor::class);
    }
}
