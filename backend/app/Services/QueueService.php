<?php

namespace App\Services;

use App\Models\QueueEntry;
use App\Models\User;
use App\Repositories\Contracts\CashClosingRepositoryInterface;
use App\Repositories\Contracts\DoctorRepositoryInterface;
use App\Repositories\Contracts\FinancialTransactionRepositoryInterface;
use App\Repositories\Contracts\QueueEntryRepositoryInterface;
use App\Support\DomainCache;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class QueueService
{
    public function __construct(
        private readonly QueueEntryRepositoryInterface $queue,
        private readonly DoctorRepositoryInterface $doctors,
        private readonly ExamResultService $examResults,
        private readonly FinancialTransactionRepositoryInterface $financialTransactions,
        private readonly CashClosingRepositoryInterface $cashClosings,
        private readonly DomainCache $cache,
    ) {}

    /**
     * Queue visibility rules by role:
     * - Técnico(a) de Laboratório (`recepcao`): sees `laboratorial` (and non-ultrasound entries); NEVER sees `ultrassom`.
     * - Médico (`medico`): sees ONLY entries assigned to their own `doctor_id` (including their `ultrassom` and `clinico`); NEVER sees `laboratorial` or other doctors' entries.
     * - Admin/Gerente (`admin`): NEVER sees `laboratorial` (lab tech only) or `ultrassom` (designated doctor only); sees `clinico`/`consulta`.
     *
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, QueueEntry>
     */
    public function list(User $user, array $filters, int $perPage = 50): LengthAwarePaginator
    {
        if (empty($filters['date']) && empty($filters['all_dates'])) {
            $filters['date'] = now()->toDateString();
        }

        $scope = $this->resolveVisibilityScope($user);
        $filters['exclude_service_types'] = $scope['exclude_service_types'];
        if ($scope['doctor_id'] !== null) {
            $filters['doctor_id'] = $scope['doctor_id'];
        }

        return $this->queue->paginate($filters, $perPage);
    }

    /**
     * @return array{exclude_service_types: list<string>, doctor_id: ?string}
     */
    private function resolveVisibilityScope(User $user): array
    {
        if ($user->hasRole('recepcao')) {
            return [
                'exclude_service_types' => ['ultrassom'],
                'doctor_id' => null,
            ];
        }

        if ($user->hasRole('medico')) {
            $ownDoctorId = $this->doctors->findByUserId($user->id)?->id
                ?? '00000000-0000-0000-0000-000000000000';

            return [
                'exclude_service_types' => ['laboratorial'],
                'doctor_id' => $ownDoctorId,
            ];
        }

        // Admin / Gerente: laboratorial belongs only to lab tech; ultrassom belongs only to designated doctor
        return [
            'exclude_service_types' => ['laboratorial', 'ultrassom'],
            'doctor_id' => null,
        ];
    }

    private function assertActorCanManageQueueEntry(User $actor, QueueEntry $entry): void
    {
        if ($entry->service_type === 'laboratorial' && ! $actor->hasRole('recepcao')) {
            throw new AuthorizationException(
                'Exames laboratoriais na fila são exclusivos para Técnico(a) de Laboratório.',
            );
        }

        if ($entry->service_type === 'ultrassom') {
            if (! $actor->hasRole('medico')) {
                throw new AuthorizationException(
                    'Exames de ultrassonografia na fila são exclusivos para o médico designado.',
                );
            }

            $ownDoctor = $this->doctors->findByUserId($actor->id);
            if ($ownDoctor === null || $entry->doctor_id !== $ownDoctor->id) {
                throw new AuthorizationException(
                    'Apenas o médico designado pode atender ou finalizar este exame de ultrassonografia na fila.',
                );
            }
        }
    }

    /**
     * Updates a queue entry status. When finalizing an entry linked to an exam (`exam_result_id`):
     * - Stamps `finished_at = now()` normally.
     * - If a report file is attached in the same request, delegates to `ExamResultService::attachResult`
     *   inside the same DB transaction (S3 private upload + promotion to `Entregue`/`Disponível` + RN-015 cleanup).
     * - Otherwise synchronizes via `syncAfterAttendanceFinalized` (`Laboratorial` stays `Em análise`,
     *   `Ultrassom`/`Clínico` without file transitions from `Aguardando` to `Realizado`).
     *
     * @param  array<string, mixed>  $data
     */
    public function updateStatus(
        string $id,
        array $data,
        ?User $actor = null,
        ?UploadedFile $file = null,
    ): QueueEntry {
        $updated = DB::transaction(function () use ($id, $data, $actor, $file): QueueEntry {
            /** @var QueueEntry $entry */
            $entry = $this->queue->findOrFail($id);
            $nextStatus = (string) $data['status'];

            if ($actor !== null) {
                $this->assertActorCanManageQueueEntry($actor, $entry);
            }

            $payload = ['status' => $nextStatus];
            if (array_key_exists('notes', $data)) {
                $payload['notes'] = $data['notes'];
            }
            if (array_key_exists('priority', $data)) {
                $payload['priority'] = $data['priority'];
            }

            if ($nextStatus === 'chamado' && ! $entry->called_at) {
                $payload['called_at'] = now();
            } elseif ($nextStatus === 'em_atendimento') {
                $payload['called_at'] = $entry->called_at ?? now();
                $payload['started_at'] = $entry->started_at ?? now();
            } elseif ($nextStatus === 'finalizado') {
                $payload['called_at'] = $entry->called_at ?? now();
                $payload['started_at'] = $entry->started_at ?? now();
                $payload['finished_at'] = now();
            }

            /** @var QueueEntry $saved */
            $saved = $this->queue->update($entry, $payload);

            if ($nextStatus === 'finalizado' && $saved->exam_result_id !== null) {
                if ($file !== null && $actor !== null) {
                    $examNotes = isset($data['exam_notes']) ? (string) $data['exam_notes'] : null;
                    $this->examResults->attachResult($actor, (string) $saved->exam_result_id, $file, $examNotes);
                } else {
                    $this->examResults->syncAfterAttendanceFinalized((string) $saved->exam_result_id);
                }
            }

            return $saved;
        });

        $this->cache->bumpMany([
            DomainCache::DOMAIN_QUEUE,
            DomainCache::DOMAIN_EXAMS,
            DomainCache::DOMAIN_DASHBOARD,
        ]);

        return $updated->load([
            'patient',
            'doctor',
            'appointment',
            'creator',
            'clinicalVisit',
            'examResult:id,title,category,status,file_path',
        ]);
    }

    public function callNext(?User $actor = null, ?string $doctorId = null, ?string $date = null): QueueEntry
    {
        $excludeServiceTypes = [];
        $scopedDoctorId = $doctorId;

        if ($actor !== null) {
            $scope = $this->resolveVisibilityScope($actor);
            $excludeServiceTypes = $scope['exclude_service_types'];
            if ($scope['doctor_id'] !== null) {
                $scopedDoctorId = $scope['doctor_id'];
            }
        }

        $next = $this->queue->findNextWaiting(
            $scopedDoctorId,
            $date ?? now()->toDateString(),
            $excludeServiceTypes,
        );

        if (! $next) {
            throw ValidationException::withMessages([
                'queue' => ['Não há pacientes aguardando na fila para os filtros selecionados.'],
            ]);
        }

        return $this->updateStatus($next->id, ['status' => 'chamado'], $actor);
    }

    /**
     * Removes a patient entry from the attendance queue and reverses any financial
     * transaction(s) linked to the same exam attendance, preserving closed cash integrity (RN-018).
     *
     * @return array{id: string, removed_financial_count: int, removed_financial_total: float}
     */
    public function remove(string $id): array
    {
        /** @var QueueEntry $entry */
        $entry = $this->queue->findOrFail($id);

        $linkedTransactions = $entry->exam_result_id !== null
            ? $this->financialTransactions->getByExamResultId((string) $entry->exam_result_id)
            : collect();

        foreach ($linkedTransactions as $tx) {
            if ($this->cashClosings->existsForDate($tx->transaction_date->toDateString())) {
                throw ValidationException::withMessages([
                    'transaction_date' => ['Não é possível remover este paciente da fila pois o caixa da data do recebimento já foi fechado.'],
                ]);
            }
        }

        $removedCount = $linkedTransactions->count();
        $removedTotal = round((float) $linkedTransactions->sum('amount'), 2);

        DB::transaction(function () use ($entry, $linkedTransactions): void {
            foreach ($linkedTransactions as $tx) {
                $this->financialTransactions->delete($tx);
            }

            $this->queue->delete($entry);
        });

        $this->cache->bumpMany([
            DomainCache::DOMAIN_QUEUE,
            DomainCache::DOMAIN_FINANCE,
            DomainCache::DOMAIN_EXAMS,
            DomainCache::DOMAIN_DASHBOARD,
        ]);

        return [
            'id' => (string) $entry->id,
            'removed_financial_count' => $removedCount,
            'removed_financial_total' => $removedTotal,
        ];
    }
}
