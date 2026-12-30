<?php

namespace App\Services;

use App\Models\Patient;
use App\Models\SecurityAuditLog;
use App\Models\User;
use App\Repositories\Contracts\PatientRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Facades\DB;

class PatientService
{
    public function __construct(
        private readonly PatientRepositoryInterface $patients,
        private readonly PatientCredentialService $credentials,
        private readonly SecurityAuditService $securityAudit,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, Patient>
     */
    public function list(User $user, array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        if (! $user->isStaff() && ! $user->hasRole('medico')) {
            $filters['user_id'] = $user->id;
        }

        return $this->patients->paginate($filters, $perPage);
    }

    public function find(string $id): Patient
    {
        return $this->patients->findOrFail($id)->load('user');
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(array $data): Patient
    {
        return DB::transaction(function () use ($data): Patient {
            $patient = $this->patients->create($data);

            if (empty($patient->user_id)) {
                $provisioned = $this->credentials->provisionForPatient($patient);
                $patient->setRelation('user', $provisioned['user']);
                $patient->setAttribute('portal_credentials', [
                    'username' => $provisioned['username'],
                    'password' => $provisioned['password'],
                ]);
            } else {
                $patient->load('user');
            }

            return $patient;
        });
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(string $id, array $data): Patient
    {
        $patient = $this->patients->findOrFail($id);

        return $this->patients->update($patient, $data)->load('user');
    }

    public function delete(string $id): bool
    {
        $patient = $this->patients->findOrFail($id);

        return $this->patients->delete($patient);
    }

    /**
     * @return array{username: string, password: string}
     */
    public function resetPortalPassword(string $id): array
    {
        $patient = $this->patients->findOrFail($id);
        $credentials = $this->credentials->resetPortalPassword($patient);

        $this->securityAudit->record(
            eventType: SecurityAuditService::EVENT_PATIENT_PORTAL_PASSWORD_RESET,
            severity: SecurityAuditLog::SEVERITY_INFO,
            metadata: [
                'patient_id' => $patient->id,
            ],
        );

        return $credentials;
    }
}
