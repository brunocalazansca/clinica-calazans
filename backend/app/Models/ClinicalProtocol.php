<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class ClinicalProtocol extends Model
{
    use HasUuids;

    public const CATEGORIES = [
        'consulta',
        'ultrassom',
        'endoscopia',
        'colonoscopia',
        'receituario',
        'atestado',
    ];

    protected $fillable = [
        'title',
        'category',
        'specialty',
        'content_template',
        'active',
        'created_by',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'active' => 'boolean',
        ];
    }

    public function creator(): BelongsTo
    {
        return $this->belongsTo(User::class, 'created_by');
    }
}
