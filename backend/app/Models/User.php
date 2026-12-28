<?php

namespace App\Models;

use Database\Factories\UserFactory;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Relations\HasOne;
use Illuminate\Foundation\Auth\User as Authenticatable;
use Illuminate\Notifications\Notifiable;
use Laravel\Sanctum\HasApiTokens;
use Spatie\Permission\Traits\HasRoles;

class User extends Authenticatable
{
    /** @use HasFactory<UserFactory> */
    use HasApiTokens, HasFactory, HasRoles, Notifiable;

    public const DEFAULT_ADMIN_EMAIL = 'bcalazanscarritilha@gmail.com';

    public const DEFAULT_ADMIN_NAME = 'Bruno Calazans Carritilha';

    public const DEFAULT_ADMIN_USERNAME = 'bruno.calazans';

    protected string $guard_name = 'web';

    public static function isDefaultAdminEmail(?string $email): bool
    {
        return $email !== null && strtolower(trim($email)) === self::DEFAULT_ADMIN_EMAIL;
    }

    /**
     * @var list<string>
     */
    protected $fillable = [
        'name',
        'username',
        'email',
        'google_id',
        'cpf',
        'phone',
        'birth_date',
        'password',
        'quick_pin_hash',
        'active',
        'onboarding_completed_at',
    ];

    /**
     * @var list<string>
     */
    protected $hidden = [
        'password',
        'quick_pin_hash',
        'remember_token',
    ];

    /**
     * @return array<string, string>
     */
    protected function casts(): array
    {
        return [
            'email_verified_at' => 'datetime',
            'birth_date' => 'date:Y-m-d',
            'password' => 'hashed',
            'active' => 'boolean',
            'onboarding_completed_at' => 'datetime',
        ];
    }

    public function patient(): HasOne
    {
        return $this->hasOne(Patient::class);
    }

    public function employee(): HasOne
    {
        return $this->hasOne(Employee::class);
    }

    public function doctor(): HasOne
    {
        return $this->hasOne(Doctor::class);
    }

    public function primaryRole(): string
    {
        $names = $this->getRoleNames()->all();
        foreach (['admin', 'recepcao', 'medico', 'paciente'] as $role) {
            if (in_array($role, $names, true)) {
                return $role;
            }
        }

        return 'paciente';
    }

    public function isStaff(): bool
    {
        return $this->hasAnyRole(['admin', 'recepcao']);
    }

    public function isActive(): bool
    {
        return $this->active !== false;
    }

    public function needsOnboarding(): bool
    {
        if ($this->onboarding_completed_at !== null) {
            return false;
        }

        if (! $this->hasAnyRole(['recepcao', 'medico'])) {
            return false;
        }

        return empty($this->cpf) || empty($this->phone) || empty($this->quick_pin_hash);
    }
}
