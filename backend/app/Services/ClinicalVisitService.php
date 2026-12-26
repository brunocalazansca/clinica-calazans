<?php

namespace App\Services;

use App\Models\ClinicalVisit;
use App\Models\Patient;
use App\Models\QueueEntry;
use App\Repositories\Contracts\ClinicalDocumentRepositoryInterface;
use App\Repositories\Contracts\ClinicalVisitRepositoryInterface;
use App\Repositories\Contracts\PatientRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Validation\ValidationException;

class ClinicalVisitService
{
    public function __construct(
        private readonly ClinicalVisitRepositoryInterface $visits,
        private readonly ClinicalDocumentRepositoryInterface $documents,
        private readonly PatientRepositoryInterface $patients,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, ClinicalVisit>
     */
    public function list(array $filters, int $perPage = 25): LengthAwarePaginator
    {
        return $this->visits->paginate($filters, $perPage);
    }

    public function find(string $id): ClinicalVisit
    {
        /** @var ClinicalVisit $visit */
        $visit = $this->visits->findOrFail($id);

        return $visit->load(['patient', 'doctor', 'queueEntry', 'documents.doctor', 'reviews.reviewer', 'corrections.requester']);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(array $data): ClinicalVisit
    {
        $visit = $this->visits->create([
            'patient_id' => $data['patient_id'],
            'doctor_id' => $data['doctor_id'],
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
            }
        }

        return $visit->load(['patient', 'doctor', 'queueEntry', 'documents']);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(string $id, array $data): ClinicalVisit
    {
        /** @var ClinicalVisit $visit */
        $visit = $this->visits->findOrFail($id);

        if ($visit->status === 'finalizado') {
            throw ValidationException::withMessages([
                'status' => ['Atendimentos finalizados exigem retificação auditada via módulo de Correções.'],
            ]);
        }

        $updated = $this->visits->update($visit, $data);

        if ($updated->status === 'finalizado' && $updated->queue_entry_id) {
            QueueEntry::where('id', $updated->queue_entry_id)->update([
                'status' => 'finalizado',
                'finished_at' => now(),
            ]);
        }

        return $updated->load(['patient', 'doctor', 'queueEntry', 'documents']);
    }

    public function delete(string $id): void
    {
        /** @var ClinicalVisit $visit */
        $visit = $this->visits->findOrFail($id);

        if ($visit->status === 'finalizado') {
            throw ValidationException::withMessages([
                'status' => ['Não é permitido excluir um prontuário já finalizado.'],
            ]);
        }

        $this->visits->delete($visit);
    }

    /**
     * @return array<string, mixed>
     */
    public function patientHistory(string $patientId): array
    {
        /** @var Patient $patient */
        $patient = $this->patients->findOrFail($patientId);
        $visits = $this->visits->forPatient($patient->id);
        $documents = $this->documents->forPatient($patient->id);
        $exams = $patient->examResults()->with('doctor')->orderByDesc('exam_date')->get();

        return [
            'patient' => $patient,
            'visits' => $visits,
            'documents' => $documents,
            'exams' => $exams,
        ];
    }
}
