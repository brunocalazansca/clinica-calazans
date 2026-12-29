<?php

namespace App\Services;

use App\Models\ClinicalDocument;
use App\Models\ClinicalProtocol;
use App\Models\User;
use App\Repositories\Contracts\ClinicalDocumentRepositoryInterface;
use App\Repositories\Contracts\ClinicalProtocolRepositoryInterface;
use App\Repositories\Contracts\DoctorRepositoryInterface;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Validation\ValidationException;

class ClinicalDocumentService
{
    public function __construct(
        private readonly ClinicalDocumentRepositoryInterface $documents,
        private readonly ClinicalProtocolRepositoryInterface $protocols,
        private readonly DoctorRepositoryInterface $doctors,
    ) {}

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
     * @return LengthAwarePaginator<int, ClinicalDocument>
     */
    public function list(User $user, array $filters, int $perPage = 25): LengthAwarePaginator
    {
        $scopedDoctorId = $this->resolveScopedDoctorId($user);
        if ($scopedDoctorId !== null) {
            $filters['doctor_id'] = $scopedDoctorId;
        }

        return $this->documents->paginate($filters, $perPage);
    }

    public function findForUser(User $user, string $id): ClinicalDocument
    {
        /** @var ClinicalDocument $document */
        $document = $this->documents->findOrFail($id);

        $scopedDoctorId = $this->resolveScopedDoctorId($user);
        if ($scopedDoctorId !== null && $document->doctor_id !== $scopedDoctorId) {
            throw new AuthorizationException('Você só pode visualizar os seus próprios documentos clínicos.');
        }

        return $document->load(['patient.user', 'doctor', 'visit', 'creator', 'reviews.reviewer', 'corrections.requester']);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(array $data, User $actor): ClinicalDocument
    {
        $doctorId = (string) $data['doctor_id'];
        if ($actor->hasRole('medico') && ! $actor->isStaff()) {
            $ownDoctor = $this->doctors->findByUserId($actor->id);
            if ($ownDoctor !== null && $doctorId !== $ownDoctor->id) {
                throw new AuthorizationException('Você só pode emitir documentos vinculados ao seu próprio CRM.');
            }
        }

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

        $pdfSettings = ClinicalDocument::normalizePdfSettingsForType(
            (string) $data['type'],
            array_merge(
                [
                    'paper' => 'a4',
                    'show_header' => true,
                    'show_signature' => true,
                ],
                is_array($data['pdf_settings'] ?? null) ? $data['pdf_settings'] : [],
            ),
        );

        $document = $this->documents->create([
            'visit_id' => $data['visit_id'] ?? null,
            'patient_id' => $data['patient_id'],
            'doctor_id' => $doctorId,
            'type' => $data['type'],
            'title' => $title,
            'content' => $content,
            'pdf_settings' => $pdfSettings,
            'issued_at' => $data['issued_at'] ?? now(),
            'created_by' => $actor->id,
        ]);

        return $document->load(['patient', 'doctor', 'visit', 'creator']);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(User $actor, string $id, array $data): ClinicalDocument
    {
        /** @var ClinicalDocument $document */
        $document = $this->documents->findOrFail($id);

        if ($actor->hasRole('medico') && ! $actor->isStaff()) {
            $ownDoctor = $this->doctors->findByUserId($actor->id);
            if ($ownDoctor !== null && $document->doctor_id !== $ownDoctor->id) {
                throw new AuthorizationException('Você só pode editar os seus próprios documentos clínicos.');
            }
        }

        if ($document->issued_at !== null) {
            throw ValidationException::withMessages([
                'issued_at' => ['Documentos já emitidos exigem retificação auditada via módulo de Correções.'],
            ]);
        }

        return $this->documents->update($document, $data)->load(['patient', 'doctor', 'visit', 'creator']);
    }

    public function delete(User $actor, string $id): void
    {
        /** @var ClinicalDocument $document */
        $document = $this->documents->findOrFail($id);

        if ($actor->hasRole('medico') && ! $actor->isStaff()) {
            $ownDoctor = $this->doctors->findByUserId($actor->id);
            if ($ownDoctor !== null && $document->doctor_id !== $ownDoctor->id) {
                throw new AuthorizationException('Você só pode excluir os seus próprios documentos clínicos.');
            }
        }

        $this->documents->delete($document);
    }

    /**
     * Structured payload ready for client-side jsPDF or server PDF rendering.
     *
     * @return array<string, mixed>
     */
    public function pdfPayload(User $user, string $id): array
    {
        $document = $this->findForUser($user, $id);

        return [
            'document' => [
                'id' => $document->id,
                'type' => $document->type,
                'title' => $document->title,
                'content' => $document->content,
                'issued_at' => $document->issued_at?->toIso8601String(),
                'pdf_settings' => $document->normalizedPdfSettings(),
            ],
            'clinic' => [
                'name' => 'Calazans Medicina e Diagnóstico',
                'subtitle' => 'Ultrassonografia · Exames Laboratoriais · Consultas Especializadas',
                'phone' => '(61) 3637-3733',
                'phones' => '(61) 3637-3733 / 9.8440-7548',
                'address' => 'QD 09 LOTE 10 LOJA 02/03 – Santa Rita – Planaltina-GO',
                'city_uf' => 'Planaltina-GO',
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
