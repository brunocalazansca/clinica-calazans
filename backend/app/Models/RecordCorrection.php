<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\MorphTo;

class RecordCorrection extends Model
{
    use HasUuids;

    protected $fillable = [
        'correctable_type',
        'correctable_id',
        'requested_by',
        'reason',
        'previous_snapshot',
        'new_snapshot',
        'applied_by',
        'applied_at',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'previous_snapshot' => 'array',
            'new_snapshot' => 'array',
            'applied_at' => 'datetime',
        ];
    }

    public function correctable(): MorphTo
    {
        return $this->morphTo();
    }

    public function requester(): BelongsTo
    {
        return $this->belongsTo(User::class, 'requested_by');
    }

    public function applier(): BelongsTo
    {
        return $this->belongsTo(User::class, 'applied_by');
    }
}
