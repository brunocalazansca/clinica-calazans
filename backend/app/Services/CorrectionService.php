<?php

namespace App\Services;

use App\Models\ClinicalDocument;
use App\Models\ClinicalVisit;
use App\Models\RecordCorrection;
use App\Models\SecurityAuditLog;
use App\Models\User;
use App\Repositories\Contracts\DoctorRepositoryInterface;
use App\Repositories\Contracts\RecordCorrectionRepositoryInterface;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Support\Arr;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\ValidationException;

class CorrectionService
{
    public function __construct(
        private readonly RecordCorrectionRepositoryInterface $corrections,
        private readonly DoctorRepositoryInterface $doctors,
        private readonly SecurityAuditService $securityAudit,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, RecordCorrection>
     */
    public function list(array $filters, int $perPage = 25, ?User $actor = null): LengthAwarePaginator
    {
        if (! empty($filters['correctable_type'])) {
            $filters['correctable_type'] = ReviewService::resolveType((string) $filters['correctable_type']);
        }

        if ($actor !== null && ! $actor->isStaff()) {
            $ownDoctor = $this->doctors->findByUserId($actor->id);
            $filters['doctor_id'] = $ownDoctor?->id ?? '00000000-0000-0000-0000-000000000000';
        }

        return $this->corrections->paginate($filters, $perPage);
    }

    /**
     * Creates a correction record capturing previous_snapshot and new_snapshot.
     * When apply_immediately is true, saves snapshots BEFORE applying changes to the target record.
     *
     * @param  array<string, mixed>  $data
     */
    public function create(array $data, User $actor): RecordCorrection
    {
        $typeClass = ReviewService::resolveType((string) $data['correctable_type']);
        /** @var ClinicalVisit|ClinicalDocument|null $target */
        $target = $typeClass::find($data['correctable_id']);

        if (! $target) {
            throw ValidationException::withMessages([
                'correctable_id' => ['Registro clínico não encontrado para correção.'],
            ]);
        }

        $this->assertDoctorOwnership($actor, $target);

        $allowedFields = $this->allowedFieldsFor($target);
        $changes = Arr::only((array) ($data['changes'] ?? $data['new_snapshot'] ?? []), $allowedFields);

        if ($changes === []) {
            throw ValidationException::withMessages([
                'changes' => ['Informe ao menos um campo clínico válido para retificação.'],
            ]);
        }

        $applyNow = (bool) ($data['apply_immediately'] ?? true);

        $created = DB::transaction(function () use ($typeClass, $target, $changes, $data, $actor, $applyNow): RecordCorrection {
            $previousSnapshot = $target->toAuditSnapshot();
            $newSnapshot = array_merge($previousSnapshot, $changes);

            // Mandatory rule: record previous_snapshot and new_snapshot BEFORE updating the finalized record.
            /** @var RecordCorrection $correction */
            $correction = $this->corrections->create([
                'correctable_type' => $typeClass,
                'correctable_id' => $target->id,
                'requested_by' => $actor->id,
                'reason' => (string) $data['reason'],
                'previous_snapshot' => $previousSnapshot,
                'new_snapshot' => $newSnapshot,
                'applied_by' => $applyNow ? $actor->id : null,
                'applied_at' => $applyNow ? now() : null,
            ]);

            if ($applyNow) {
                $target->fill($changes);
                $target->save();
            }

            return $correction->load(['requester', 'applier', 'correctable']);
        });

        if ($applyNow) {
            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_RECORD_CORRECTION_APPLIED,
                severity: SecurityAuditLog::SEVERITY_INFO,
                metadata: [
                    'correction_id' => $created->id,
                    'target_type' => class_basename($typeClass),
                    'target_id' => $target->id,
                    'changed_fields' => array_keys($changes),
                ],
                actor: $actor,
            );
        }

        return $created;
    }

    public function apply(string $id, User $actor): RecordCorrection
    {
        $applied = DB::transaction(function () use ($id, $actor): array {
            /** @var RecordCorrection $correction */
            $correction = $this->corrections->findOrFail($id);

            if ($correction->applied_at !== null) {
                throw ValidationException::withMessages([
                    'correction' => ['Esta correção já foi aplicada anteriormente.'],
                ]);
            }

            /** @var ClinicalVisit|ClinicalDocument|null $target */
            $target = $correction->correctable;
            if (! $target) {
                throw ValidationException::withMessages([
                    'correctable_id' => ['Registro de destino não encontrado.'],
                ]);
            }

            $this->assertDoctorOwnership($actor, $target);

            $allowedFields = $this->allowedFieldsFor($target);
            $previousSnapshot = $target->toAuditSnapshot();
            $changes = Arr::only((array) $correction->new_snapshot, $allowedFields);
            $newSnapshot = array_merge($previousSnapshot, $changes);

            // Persist exact before/after snapshots before mutating the clinical record
            $correction = $this->corrections->update($correction, [
                'previous_snapshot' => $previousSnapshot,
                'new_snapshot' => $newSnapshot,
                'applied_by' => $actor->id,
                'applied_at' => now(),
            ]);

            $target->fill($changes);
            $target->save();

            return [
                'correction' => $correction->load(['requester', 'applier', 'correctable']),
                'target' => $target,
                'changed_fields' => array_keys($changes),
            ];
        });

        $this->securityAudit->record(
            eventType: SecurityAuditService::EVENT_RECORD_CORRECTION_APPLIED,
            severity: SecurityAuditLog::SEVERITY_INFO,
            metadata: [
                'correction_id' => $applied['correction']->id,
                'target_type' => class_basename($applied['target']::class),
                'target_id' => $applied['target']->id,
                'changed_fields' => $applied['changed_fields'],
            ],
            actor: $actor,
        );

        return $applied['correction'];
    }

    private function assertDoctorOwnership(User $actor, ClinicalVisit|ClinicalDocument $target): void
    {
        if ($actor->isStaff()) {
            return;
        }

        $ownDoctor = $this->doctors->findByUserId($actor->id);
        if ($ownDoctor === null || $target->doctor_id !== $ownDoctor->id) {
            throw new AuthorizationException('Você só pode retificar os seus próprios registros clínicos.');
        }
    }

    /**
     * @return list<string>
     */
    private function allowedFieldsFor(ClinicalVisit|ClinicalDocument $target): array
    {
        if ($target instanceof ClinicalVisit) {
            return ['visit_date', 'chief_complaint', 'anamnesis', 'physical_exam', 'diagnosis', 'conduct', 'status'];
        }

        return ['type', 'title', 'content', 'pdf_settings'];
    }
}
