<?php

namespace App\Services;

use App\Models\ClinicalVisit;
use App\Models\Patient;
use App\Models\QueueEntry;
use App\Models\User;
use App\Repositories\Contracts\ClinicalDocumentRepositoryInterface;
use App\Repositories\Contracts\ClinicalVisitRepositoryInterface;
use App\Repositories\Contracts\DoctorRepositoryInterface;
use App\Repositories\Contracts\PatientRepositoryInterface;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Validation\ValidationException;

class ClinicalVisitService
{
    public function __construct(
        private readonly ClinicalVisitRepositoryInterface $visits,
        private readonly ClinicalDocumentRepositoryInterface $documents,
        private readonly PatientRepositoryInterface $patients,
        private readonly DoctorRepositoryInterface $doctors,
        private readonly ExamResultService $examResults,
    ) {}

    /**
     * Returns the logged-in doctor's ID when the user is a `medico` (non-staff).
     * Returns `null` for `admin` and `recepcao`, who have read-only/print visibility across all doctors.
     */
    private function resolveScopedDoctorId(User $user): ?string
    {
        if ($user->isStaff()) {
            return null;
        }

        if ($user->hasRole('medico')) {
            return $this->doctors->findByUserId($user->id)?->id ?? '00000000-0000-0000-0000-000000000000';
        }

        return '00000000-0000-0000-0000-000000000000';
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, ClinicalVisit>
     */
    public function list(User $user, array $filters, int $perPage = 25): LengthAwarePaginator
    {
        $scopedDoctorId = $this->resolveScopedDoctorId($user);
        if ($scopedDoctorId !== null) {
            $filters['doctor_id'] = $scopedDoctorId;
        }

        return $this->visits->paginate($filters, $perPage);
    }

    public function findForUser(User $user, string $id): ClinicalVisit
    {
        /** @var ClinicalVisit $visit */
        $visit = $this->visits->findOrFail($id);

        $scopedDoctorId = $this->resolveScopedDoctorId($user);
        if ($scopedDoctorId !== null && $visit->doctor_id !== $scopedDoctorId) {
            throw new AuthorizationException('Você só pode visualizar os seus próprios atendimentos.');
        }

        return $visit->load(['patient', 'doctor', 'queueEntry', 'documents.doctor', 'reviews.reviewer', 'corrections.requester']);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(User $user, array $data): ClinicalVisit
    {
        $doctorId = (string) $data['doctor_id'];
        if ($user->hasRole('medico') && ! $user->isStaff()) {
            $ownDoctor = $this->doctors->findByUserId($user->id);
            if ($ownDoctor !== null) {
                if ($doctorId !== $ownDoctor->id) {
                    throw new AuthorizationException('Você só pode registrar atendimentos vinculados ao seu próprio CRM.');
                }
                $doctorId = $ownDoctor->id;
            }
        }

        $visit = $this->visits->create([
            'patient_id' => $data['patient_id'],
            'doctor_id' => $doctorId,
            'queue_entry_id' => $data['queue_entry_id'] ?? null,
            'visit_date' => $data['visit_date'] ?? now()->toDateString(),
            'chief_complaint' => $data['chief_complaint'] ?? null,
            'anamnesis' => $data['anamnesis'] ?? null,
            'physical_exam' => $data['physical_exam'] ?? null,
            'diagnosis' => $data['diagnosis'] ?? null,
            'conduct' => $data['conduct'] ?? null,
            'status' => $data['status'] ?? 'rascunho',
        ]);

        if (! empty($data['queue_entry_id'])) {
            $queueEntry = QueueEntry::find($data['queue_entry_id']);
            if ($queueEntry) {
                $targetStatus = ($visit->status === 'finalizado') ? 'finalizado' : 'em_atendimento';
                $queueEntry->update([
                    'status' => $targetStatus,
                    'called_at' => $queueEntry->called_at ?? now(),
                    'started_at' => $queueEntry->started_at ?? now(),
                    'finished_at' => $targetStatus === 'finalizado' ? now() : $queueEntry->finished_at,
                ]);
                if ($targetStatus === 'finalizado' && $queueEntry->exam_result_id !== null) {
                    $this->examResults->syncAfterAttendanceFinalized((string) $queueEntry->exam_result_id);
                }
            }
        }

        return $visit->load(['patient', 'doctor', 'queueEntry', 'documents']);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(User $user, string $id, array $data): ClinicalVisit
    {
        /** @var ClinicalVisit $visit */
        $visit = $this->visits->findOrFail($id);

        if ($user->hasRole('medico') && ! $user->isStaff()) {
            $ownDoctor = $this->doctors->findByUserId($user->id);
            if ($ownDoctor !== null && $visit->doctor_id !== $ownDoctor->id) {
                throw new AuthorizationException('Você só pode editar os seus próprios atendimentos.');
            }
        }

        if ($visit->status === 'finalizado') {
            throw ValidationException::withMessages([
                'status' => ['Atendimentos finalizados exigem retificação auditada via módulo de Correções.'],
            ]);
        }

        $updated = $this->visits->update($visit, $data);

        if ($updated->status === 'finalizado' && $updated->queue_entry_id) {
            $queueEntry = QueueEntry::find($updated->queue_entry_id);
            if ($queueEntry) {
                $queueEntry->update([
                    'status' => 'finalizado',
                    'finished_at' => now(),
                ]);
                if ($queueEntry->exam_result_id !== null) {
                    $this->examResults->syncAfterAttendanceFinalized((string) $queueEntry->exam_result_id);
                }
            }
        }

        return $updated->load(['patient', 'doctor', 'queueEntry', 'documents']);
    }

    public function delete(User $user, string $id): void
    {
        /** @var ClinicalVisit $visit */
        $visit = $this->visits->findOrFail($id);

        if ($user->hasRole('medico') && ! $user->isStaff()) {
            $ownDoctor = $this->doctors->findByUserId($user->id);
            if ($ownDoctor !== null && $visit->doctor_id !== $ownDoctor->id) {
                throw new AuthorizationException('Você só pode excluir os seus próprios atendimentos.');
            }
        }

        if ($visit->status === 'finalizado') {
            throw ValidationException::withMessages([
                'status' => ['Não é permitido excluir um prontuário já finalizado.'],
            ]);
        }

        $this->visits->delete($visit);
    }

    /**
     * Returns patient clinical history scoped by role:
     * - `medico`: ONLY visits, exams, and documents belonging to the logged-in doctor.
     * - `admin` and `recepcao`: full history across all doctors (read-only / print).
     *
     * @return array<string, mixed>
     */
    public function patientHistory(User $user, string $patientId): array
    {
        /** @var Patient $patient */
        $patient = $this->patients->findOrFail($patientId);
        $scopedDoctorId = $this->resolveScopedDoctorId($user);

        $visits = $this->visits->forPatient($patient->id);
        $documents = $this->documents->forPatient($patient->id);
        $examsQuery = $patient->examResults()->with(['patient.user', 'doctor'])->orderByDesc('exam_date');

        if ($scopedDoctorId !== null) {
            $visits = $visits->where('doctor_id', $scopedDoctorId)->values();
            $documents = $documents->where('doctor_id', $scopedDoctorId)->values();
            $examsQuery->where('doctor_id', $scopedDoctorId);
        }

        return [
            'patient' => $patient,
            'visits' => $visits,
            'documents' => $documents,
            'exams' => $examsQuery->get(),
        ];
    }
}
