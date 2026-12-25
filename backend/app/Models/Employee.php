<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Employee extends Model
{
    use HasUuids;

    protected $fillable = [
        'user_id',
        'full_name',
        'cpf',
        'email',
        'job_title',
        'department',
        'base_salary',
        'daily_hours_target',
        'expected_lunch_out',
        'expected_clock_out',
        'hire_date',
        'active',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'base_salary' => 'float',
            'daily_hours_target' => 'integer',
            'hire_date' => 'date:Y-m-d',
            'active' => 'boolean',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function timeEntries(): HasMany
    {
        return $this->hasMany(TimeEntry::class);
    }

    public function daysOff(): HasMany
    {
        return $this->hasMany(EmployeeDayOff::class);
    }

    public function salaryAdvances(): HasMany
    {
        return $this->hasMany(SalaryAdvance::class);
    }
}
