<?php

namespace App\Services;

use App\Models\QueueEntry;
use App\Models\User;
use App\Repositories\Contracts\QueueEntryRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Validation\ValidationException;

class QueueService
{
    public function __construct(
        private readonly QueueEntryRepositoryInterface $queue,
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
     * @param  array<string, mixed>  $data
     */
    public function enqueue(array $data, User $actor): QueueEntry
    {
        $entry = $this->queue->create([
            'patient_id' => $data['patient_id'],
            'doctor_id' => $data['doctor_id'],
            'appointment_id' => $data['appointment_id'] ?? null,
            'service_type' => $data['service_type'] ?? 'consulta',
            'priority' => $data['priority'] ?? 'normal',
            'status' => 'aguardando',
            'notes' => $data['notes'] ?? null,
            'created_by' => $actor->id,
        ]);

        return $entry->load(['patient', 'doctor', 'appointment', 'creator', 'clinicalVisit']);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function updateStatus(string $id, array $data): QueueEntry
    {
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

        $updated = $this->queue->update($entry, $payload);

        return $updated->load(['patient', 'doctor', 'appointment', 'creator', 'clinicalVisit']);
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
