<?php

namespace App\Models;

use Illuminate\Contracts\Encryption\DecryptException;
use Illuminate\Database\Eloquent\Concerns\HasUuids;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\Crypt;

class Patient extends Model
{
    use HasUuids;

    protected $fillable = [
        'user_id',
        'full_name',
        'cpf',
        'birth_date',
        'phone',
        'email',
        'portal_password_encrypted',
    ];

    /**
     * @var list<string>
     */
    protected $hidden = [
        'portal_password_encrypted',
    ];

    public function decryptedPortalPassword(): ?string
    {
        if (empty($this->portal_password_encrypted)) {
            return null;
        }

        try {
            return Crypt::decryptString((string) $this->portal_password_encrypted);
        } catch (DecryptException) {
            return null;
        }
    }

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'birth_date' => 'date:Y-m-d',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function appointments(): HasMany
    {
        return $this->hasMany(Appointment::class);
    }

    public function examResults(): HasMany
    {
        return $this->hasMany(ExamResult::class);
    }

    public function financialTransactions(): HasMany
    {
        return $this->hasMany(FinancialTransaction::class);
    }

    public function queueEntries(): HasMany
    {
        return $this->hasMany(QueueEntry::class);
    }

    public function clinicalVisits(): HasMany
    {
        return $this->hasMany(ClinicalVisit::class);
    }

    public function clinicalDocuments(): HasMany
    {
        return $this->hasMany(ClinicalDocument::class);
    }
}
