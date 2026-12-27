<?php

namespace App\Services;

use App\Models\ClinicalDocument;
use App\Models\ClinicalProtocol;
use App\Models\User;
use App\Repositories\Contracts\ClinicalDocumentRepositoryInterface;
use App\Repositories\Contracts\ClinicalProtocolRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Validation\ValidationException;

class ClinicalDocumentService
{
    public function __construct(
        private readonly ClinicalDocumentRepositoryInterface $documents,
        private readonly ClinicalProtocolRepositoryInterface $protocols,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, ClinicalDocument>
     */
    public function list(array $filters, int $perPage = 25): LengthAwarePaginator
    {
        return $this->documents->paginate($filters, $perPage);
    }

    public function find(string $id): ClinicalDocument
    {
        /** @var ClinicalDocument $document */
        $document = $this->documents->findOrFail($id);

        return $document->load(['patient.user', 'doctor', 'visit', 'creator', 'reviews.reviewer', 'corrections.requester']);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(array $data, User $actor): ClinicalDocument
    {
        $title = $data['title'] ?? null;
        $content = $data['content'] ?? null;

        if (! empty($data['protocol_id'])) {
            /** @var ClinicalProtocol $protocol */
            $protocol = $this->protocols->findOrFail((string) $data['protocol_id']);
            $title = $title ?: $protocol->title;
            $content = $content ?: $protocol->content_template;
        }

        if (! $title || ! $content) {
            throw ValidationException::withMessages([
                'content' => ['Informe o título e o conteúdo do documento ou selecione um protocolo clínico.'],
            ]);
        }

        $document = $this->documents->create([
            'visit_id' => $data['visit_id'] ?? null,
            'patient_id' => $data['patient_id'],
            'doctor_id' => $data['doctor_id'],
            'type' => $data['type'],
            'title' => $title,
            'content' => $content,
            'pdf_settings' => $data['pdf_settings'] ?? [
                'paper' => 'a4',
                'show_header' => true,
                'show_signature' => true,
            ],
            'issued_at' => $data['issued_at'] ?? now(),
            'created_by' => $actor->id,
        ]);

        return $document->load(['patient', 'doctor', 'visit', 'creator']);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(string $id, array $data): ClinicalDocument
    {
        /** @var ClinicalDocument $document */
        $document = $this->documents->findOrFail($id);

        if ($document->issued_at !== null) {
            throw ValidationException::withMessages([
                'issued_at' => ['Documentos já emitidos exigem retificação auditada via módulo de Correções.'],
            ]);
        }

        return $this->documents->update($document, $data)->load(['patient', 'doctor', 'visit', 'creator']);
    }

    public function delete(string $id): void
    {
        /** @var ClinicalDocument $document */
        $document = $this->documents->findOrFail($id);
        $this->documents->delete($document);
    }

    /**
     * Structured payload ready for client-side jsPDF or server PDF rendering.
     *
     * @return array<string, mixed>
     */
    public function pdfPayload(string $id): array
    {
        $document = $this->find($id);

        return [
            'document' => [
                'id' => $document->id,
                'type' => $document->type,
                'title' => $document->title,
                'content' => $document->content,
                'issued_at' => $document->issued_at?->toIso8601String(),
                'pdf_settings' => $document->pdf_settings ?? [],
            ],
            'clinic' => [
                'name' => 'Calazans Medicina e Diagnóstico',
                'subtitle' => 'Ultrassonografia · Exames Laboratoriais · Consultas Especializadas',
                'phone' => '(61) 3637-3733',
            ],
            'patient' => [
                'id' => $document->patient?->id,
                'full_name' => $document->patient?->full_name,
                'cpf' => $document->patient?->cpf,
                'birth_date' => $document->patient?->birth_date?->toDateString(),
                'username' => $document->patient?->user?->username,
            ],
            'doctor' => [
                'id' => $document->doctor?->id,
                'full_name' => $document->doctor?->full_name,
                'crm' => $document->doctor?->crm,
                'specialty' => $document->doctor?->specialty,
            ],
        ];
    }
}
