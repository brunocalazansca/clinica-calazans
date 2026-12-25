<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class EmployeeDayOff extends Model
{
    use HasUuids;

    protected $table = 'employee_days_off';

    public const STATUSES = [
        'Pendente',
        'Aprovado',
        'Recusado',
    ];

    protected $fillable = [
        'employee_id',
        'off_date',
        'deduct_from_overtime',
        'hours_deducted',
        'status',
        'approved_by',
        'notes',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'off_date' => 'date:Y-m-d',
            'deduct_from_overtime' => 'boolean',
            'hours_deducted' => 'integer',
        ];
    }

    public function employee(): BelongsTo
    {
        return $this->belongsTo(Employee::class);
    }

    public function approver(): BelongsTo
    {
        return $this->belongsTo(User::class, 'approved_by');
    }
}
