<?php

namespace App\Services;

use App\Models\QueueEntry;
use App\Models\User;
use App\Repositories\Contracts\QueueEntryRepositoryInterface;
use App\Support\DomainCache;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class QueueService
{
    public function __construct(
        private readonly QueueEntryRepositoryInterface $queue,
        private readonly ExamResultService $examResults,
        private readonly DomainCache $cache,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, QueueEntry>
     */
    public function list(array $filters, int $perPage = 50): LengthAwarePaginator
    {
        if (empty($filters['date']) && empty($filters['all_dates'])) {
            $filters['date'] = now()->toDateString();
        }

        return $this->queue->paginate($filters, $perPage);
    }

    /**
     * Updates a queue entry status. When finalizing an entry linked to an exam (`exam_result_id`):
     * - Stamps `finished_at = now()` normally.
     * - Leaves the linked exam in `Em análise` (RN-012) if no report file is attached.
     * - If a report file is attached in the same request, delegates to `ExamResultService::attachResult`
     *   inside the same DB transaction (S3 private upload + promotion to `Disponível` + RN-015 cleanup).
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

            if (
                $nextStatus === 'finalizado'
                && $saved->exam_result_id !== null
                && $file !== null
                && $actor !== null
            ) {
                $examNotes = isset($data['exam_notes']) ? (string) $data['exam_notes'] : null;
                $this->examResults->attachResult($actor, (string) $saved->exam_result_id, $file, $examNotes);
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

    public function callNext(?string $doctorId = null, ?string $date = null): QueueEntry
    {
        $next = $this->queue->findNextWaiting($doctorId, $date ?? now()->toDateString());

        if (! $next) {
            throw ValidationException::withMessages([
                'queue' => ['Não há pacientes aguardando na fila para os filtros selecionados.'],
            ]);
        }

        return $this->updateStatus($next->id, ['status' => 'chamado']);
    }
}
