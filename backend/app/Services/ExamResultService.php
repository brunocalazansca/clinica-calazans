<?php

namespace App\Services;

use App\Models\ExamResult;
use App\Models\QueueEntry;
use App\Models\User;
use App\Repositories\Contracts\CashClosingRepositoryInterface;
use App\Repositories\Contracts\DoctorRepositoryInterface;
use App\Repositories\Contracts\ExamResultRepositoryInterface;
use App\Repositories\Contracts\FinancialTransactionRepositoryInterface;
use App\Repositories\Contracts\PatientRepositoryInterface;
use App\Repositories\Contracts\QueueEntryRepositoryInterface;
use App\Support\DomainCache;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\UploadedFile;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\ValidationException;

class ExamResultService
{
    public const DISK = 'exam_results';

    public function __construct(
        private readonly ExamResultRepositoryInterface $examResults,
        private readonly PatientRepositoryInterface $patients,
        private readonly DoctorRepositoryInterface $doctors,
        private readonly PatientCredentialService $patientCredentials,
        private readonly QueueEntryRepositoryInterface $queueEntries,
        private readonly FinancialTransactionService $financialTransactionsService,
        private readonly FinancialTransactionRepositoryInterface $financialTransactions,
        private readonly CashClosingRepositoryInterface $cashClosings,
        private readonly DomainCache $cache,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, ExamResult>
     */
    public function list(User $user, array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        if (! $user->isStaff() && ! $user->hasRole('medico')) {
            $patient = $this->patients->findByUserId($user->id);
            $filters['patient_id'] = $patient?->id ?? '00000000-0000-0000-0000-000000000000';
            $filters['exclude_in_analysis'] = true;
        }

        $filters['include_financial'] = $user->isStaff();

        return $this->examResults->paginate($filters, $perPage);
    }

    public function findForUser(User $user, string $id): ExamResult
    {
        $relations = ['patient.user', 'doctor'];
        if ($user->isStaff()) {
            $relations[] = 'financialTransactions.examCatalog';
        }

        $exam = $this->examResults->findOrFail($id)->load($relations);
        $this->authorizeAccess($user, $exam);

        return $exam;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(User $user, array $data, ?UploadedFile $file = null): ExamResult
    {
        $tz = (string) config('app.timezone', 'America/Sao_Paulo');
        $uploadedPath = null;
        $sendToQueue = array_key_exists('send_to_queue', $data) && $data['send_to_queue'] !== null
            ? filter_var($data['send_to_queue'], FILTER_VALIDATE_BOOLEAN)
            : ($file === null);
        $queuePriority = ! empty($data['queue_priority']) && in_array($data['queue_priority'], QueueEntry::PRIORITIES, true)
            ? (string) $data['queue_priority']
            : 'normal';

        $registerInCash = array_key_exists('register_in_cash', $data) && $data['register_in_cash'] !== null
            ? filter_var($data['register_in_cash'], FILTER_VALIDATE_BOOLEAN)
            : true;
        $paymentMethod = ! empty($data['payment_method'])
            ? (string) $data['payment_method']
            : 'Dinheiro';
        $transactionDate = ! empty($data['transaction_date'])
            ? (string) $data['transaction_date']
            : now($tz)->toDateString();

        $catalogIds = [];
        if (! empty($data['exam_catalog_id']) && is_string($data['exam_catalog_id'])) {
            $catalogIds[] = trim($data['exam_catalog_id']);
        }
        if (! empty($data['exam_catalog_ids']) && is_array($data['exam_catalog_ids'])) {
            foreach ($data['exam_catalog_ids'] as $cid) {
                if (is_string($cid) && trim($cid) !== '') {
                    $catalogIds[] = trim($cid);
                }
            }
        }
        $catalogIds = array_values(array_unique($catalogIds));

        // Never allow client-submitted financial overrides or non-column payload keys into exam_results
        unset(
            $data['send_to_queue'],
            $data['queue_priority'],
            $data['register_in_cash'],
            $data['payment_method'],
            $data['transaction_date'],
            $data['exam_catalog_id'],
            $data['exam_catalog_ids'],
            $data['amount'],
            $data['financial_category'],
        );

        $data['exam_date'] = ! empty($data['exam_date']) ? $data['exam_date'] : now($tz)->toDateString();

        $category = (string) $data['category'];

        if (ExamResult::isLaboratoryCategory($category)) {
            $data['doctor_id'] = null;
        }

        if ($file !== null) {
            $extension = strtolower($file->getClientOriginalExtension() ?: $file->extension() ?: 'pdf');
            $uploadedPath = sprintf('%s/%s.%s', $data['patient_id'], Str::uuid(), $extension);
            Storage::disk(self::DISK)->putFileAs(
                dirname($uploadedPath),
                $file,
                basename($uploadedPath),
                [
                    'visibility' => 'private',
                    'ContentType' => $file->getMimeType() ?: 'application/octet-stream',
                ],
            );
            $data['file_path'] = $uploadedPath;
            $status = ExamResult::uploadedStatusForCategory($category);
            $now = now();
            $data['released_at'] = $now;
            if ($status === ExamResult::STATUS_DELIVERED) {
                $data['delivered_at'] = $now;
            }
        } else {
            // Status is always derived server-side from category when no file is attached:
            // Laboratorial -> "Em análise"; Ultrassom/Ultrassonografia -> "Aguardando"; Clínico -> "Realizado".
            $data['file_path'] = null;
            $status = ExamResult::withoutFileStatusForCategory($category);
            $data['released_at'] = null;
            $data['delivered_at'] = null;
        }

        $data['uploaded_by'] = $user->id;
        $data['status'] = $status;

        try {
            $created = DB::transaction(function () use (
                $data,
                $sendToQueue,
                $queuePriority,
                $registerInCash,
                $paymentMethod,
                $transactionDate,
                $catalogIds,
                $user,
            ): ExamResult {
                /** @var ExamResult $exam */
                $exam = $this->examResults->create($data);
                $patient = $this->patients->findOrFail((string) $exam->patient_id);
                $this->patientCredentials->ensureExamProtocolCredentials($patient);

                if ($sendToQueue) {
                    $this->queueEntries->create([
                        'patient_id' => $exam->patient_id,
                        'doctor_id' => $exam->doctor_id,
                        'exam_result_id' => $exam->id,
                        'service_type' => $this->mapCategoryToServiceType((string) $exam->category),
                        'priority' => $queuePriority,
                        'status' => 'aguardando',
                        'notes' => $exam->notes,
                        'created_by' => $user->id,
                    ]);
                }

                if ($registerInCash) {
                    $txNotes = $exam->notes
                        ? 'Lançamento automático de exame: '.$exam->notes
                        : 'Lançamento automático via cadastro de exames';

                    if ($catalogIds !== []) {
                        $this->financialTransactionsService->createForCatalogItems(
                            $user,
                            (string) $exam->patient_id,
                            $catalogIds,
                            $paymentMethod,
                            $transactionDate,
                            $txNotes,
                            (string) $exam->id,
                        );
                    } elseif ((string) $exam->category === 'Clínico') {
                        $this->financialTransactionsService->createFixedClinicalForExam(
                            $user,
                            (string) $exam->patient_id,
                            (string) $exam->id,
                            $exam->title ?: 'Exame Clínico',
                            $paymentMethod,
                            $transactionDate,
                            $txNotes,
                        );
                    } else {
                        throw ValidationException::withMessages([
                            'exam_catalog_ids' => ['Selecione ao menos um exame ativo do catálogo para lançamento no caixa.'],
                        ]);
                    }
                }

                return $exam;
            });

            $domains = [
                DomainCache::DOMAIN_EXAMS,
                DomainCache::DOMAIN_DASHBOARD,
            ];
            if ($sendToQueue) {
                $domains[] = DomainCache::DOMAIN_QUEUE;
            }
            if ($registerInCash) {
                $domains[] = DomainCache::DOMAIN_FINANCE;
            }
            $this->cache->bumpMany($domains);

            $loaded = $created->load(['patient.user', 'doctor', 'queueEntry', 'financialTransactions.examCatalog']);
            $loaded->setAttribute('expose_portal_password', true);

            return $loaded;
        } catch (\Throwable $e) {
            if ($uploadedPath !== null) {
                Storage::disk(self::DISK)->delete($uploadedPath);
            }

            throw $e;
        }
    }

    private function mapCategoryToServiceType(string $category): string
    {
        return match ($category) {
            'Laboratorial' => 'laboratorial',
            'Clínico' => 'clinico',
            'Ultrassom', 'Ultrassonografia' => 'ultrassom',
            default => 'laboratorial',
        };
    }

    /**
     * Attaches (or replaces) the exam result file in private S3 storage and promotes status by category:
     * - Laboratorial -> "Entregue"
     * - Ultrassom / Ultrassonografia / Clínico / legacy -> "Disponível"
     */
    public function attachResult(User $user, string $id, UploadedFile $file, ?string $notes = null): ExamResult
    {
        $exam = $this->examResults->findOrFail($id);

        if ($user->hasRole('medico') && ! $user->isStaff() && $exam->doctor_id !== null) {
            $ownDoctor = $this->doctors->findByUserId($user->id);
            if ($ownDoctor === null || $exam->doctor_id !== $ownDoctor->id) {
                throw new AuthorizationException('Apenas o médico responsável pode anexar ou substituir o laudo deste exame.');
            }
        }

        $oldPath = $exam->file_path;

        $extension = strtolower($file->getClientOriginalExtension() ?: $file->extension() ?: 'pdf');
        $uploadedPath = sprintf('%s/%s.%s', $exam->patient_id, Str::uuid(), $extension);

        Storage::disk(self::DISK)->putFileAs(
            dirname($uploadedPath),
            $file,
            basename($uploadedPath),
            [
                'visibility' => 'private',
                'ContentType' => $file->getMimeType() ?: 'application/octet-stream',
            ],
        );

        $now = now();
        $targetStatus = ExamResult::uploadedStatusForCategory((string) $exam->category);
        $updates = [
            'file_path' => $uploadedPath,
            'status' => $targetStatus,
            'released_at' => $exam->released_at ?? $now,
            'uploaded_by' => $user->id,
        ];

        if ($targetStatus === ExamResult::STATUS_DELIVERED) {
            $updates['delivered_at'] = $exam->delivered_at ?? $now;
        }

        if ($notes !== null && trim($notes) !== '') {
            $updates['notes'] = trim($notes);
        }

        try {
            $updated = $this->examResults->update($exam, $updates)->load(['patient.user', 'doctor']);
            if ($oldPath !== null && $oldPath !== $uploadedPath) {
                Storage::disk(self::DISK)->delete($oldPath);
            }

            $this->cache->bumpMany([
                DomainCache::DOMAIN_EXAMS,
                DomainCache::DOMAIN_QUEUE,
                DomainCache::DOMAIN_DASHBOARD,
            ]);

            return $updated;
        } catch (\Throwable $e) {
            Storage::disk(self::DISK)->delete($uploadedPath);

            throw $e;
        }
    }

    /**
     * Synchronizes linked exam status after its attendance is finalized without a newly uploaded file:
     * - Laboratorial stays untouched ("Em análise" until PDF upload, or "Entregue" if already uploaded).
     * - Ultrassom / Ultrassonografia / Clínico without file transitions to "Realizado" (released_at null).
     * - Any exam that already has an attached file keeps its uploaded status ("Entregue" / "Disponível").
     */
    public function syncAfterAttendanceFinalized(string $id): ExamResult
    {
        $exam = $this->examResults->findOrFail($id);

        if (ExamResult::isLaboratoryCategory((string) $exam->category)) {
            return $exam->load(['patient.user', 'doctor']);
        }

        if ($exam->file_path !== null) {
            $targetStatus = ExamResult::uploadedStatusForCategory((string) $exam->category);
            if ($exam->status !== $targetStatus) {
                $exam = $this->examResults->update($exam, [
                    'status' => $targetStatus,
                    'released_at' => $exam->released_at ?? now(),
                ]);
            }

            return $exam->load(['patient.user', 'doctor']);
        }

        if ($exam->status !== ExamResult::STATUS_PERFORMED || $exam->released_at !== null) {
            $exam = $this->examResults->update($exam, [
                'status' => ExamResult::STATUS_PERFORMED,
                'released_at' => null,
            ]);
        }

        return $exam->load(['patient.user', 'doctor']);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(string $id, array $data, ?UploadedFile $file = null): ExamResult
    {
        $exam = $this->examResults->findOrFail($id);
        $oldPath = $exam->file_path;
        $uploadedPath = null;

        $nextCategory = (string) ($data['category'] ?? $exam->category);
        if (ExamResult::isLaboratoryCategory($nextCategory)) {
            $data['doctor_id'] = null;
        }
        $willHaveFile = ($file !== null) || ($exam->file_path !== null);

        if ($file !== null && ! array_key_exists('status', $data)) {
            $nextStatus = ExamResult::uploadedStatusForCategory($nextCategory);
        } elseif (! array_key_exists('status', $data) && array_key_exists('category', $data) && $nextCategory !== $exam->category) {
            $nextStatus = $willHaveFile
                ? ExamResult::uploadedStatusForCategory($nextCategory)
                : ExamResult::withoutFileStatusForCategory($nextCategory);
        } else {
            $nextStatus = (string) ($data['status'] ?? $exam->status);
        }

        $this->assertValidStatusForCategory($nextCategory, $nextStatus, $willHaveFile);

        if ($file !== null) {
            $extension = strtolower($file->getClientOriginalExtension() ?: $file->extension() ?: 'pdf');
            $patientId = (string) ($data['patient_id'] ?? $exam->patient_id);
            $uploadedPath = sprintf('%s/%s.%s', $patientId, Str::uuid(), $extension);
            Storage::disk(self::DISK)->putFileAs(
                dirname($uploadedPath),
                $file,
                basename($uploadedPath),
                [
                    'visibility' => 'private',
                    'ContentType' => $file->getMimeType() ?: 'application/octet-stream',
                ],
            );
            $data['file_path'] = $uploadedPath;
        }

        $data['status'] = $nextStatus;

        if (in_array($nextStatus, ExamResult::RELEASED_STATUSES, true)) {
            if ($exam->released_at === null) {
                $data['released_at'] = now();
            }
            if ($nextStatus === ExamResult::STATUS_DELIVERED && $exam->delivered_at === null) {
                $data['delivered_at'] = now();
            }
        }

        try {
            $updated = $this->examResults->update($exam, $data)->load(['patient.user', 'doctor']);
            if ($uploadedPath !== null && $oldPath !== null && $oldPath !== $uploadedPath) {
                Storage::disk(self::DISK)->delete($oldPath);
            }

            $this->cache->bumpMany([
                DomainCache::DOMAIN_EXAMS,
                DomainCache::DOMAIN_QUEUE,
                DomainCache::DOMAIN_DASHBOARD,
            ]);

            return $updated;
        } catch (\Throwable $e) {
            if ($uploadedPath !== null) {
                Storage::disk(self::DISK)->delete($uploadedPath);
            }

            throw $e;
        }
    }

    private function assertValidStatusForCategory(string $category, string $status, bool $hasFile): void
    {
        $allowed = ExamResult::allowedStatusesForCategory($category);

        if (! in_array($status, $allowed, true)) {
            $message = ExamResult::isLaboratoryCategory($category)
                ? 'Exames laboratoriais aceitam apenas os status "Em análise" ou "Entregue".'
                : (ExamResult::isUltrasoundCategory($category)
                    ? 'Exames de ultrassonografia aceitam apenas os status "Aguardando", "Realizado" ou "Disponível".'
                    : 'Esta categoria aceita apenas os status "Realizado" ou "Disponível".');

            throw ValidationException::withMessages(['status' => [$message]]);
        }

        if (in_array($status, ExamResult::RELEASED_STATUSES, true) && ! $hasFile) {
            throw ValidationException::withMessages([
                'status' => ["Não é possível definir o status \"{$status}\" sem um arquivo digital anexado."],
            ]);
        }

        if (! in_array($status, ExamResult::RELEASED_STATUSES, true) && $hasFile) {
            $expected = ExamResult::uploadedStatusForCategory($category);

            throw ValidationException::withMessages([
                'status' => ["Exames com arquivo anexado devem permanecer com o status \"{$expected}\"."],
            ]);
        }
    }

    public function delete(string $id): bool
    {
        $exam = $this->examResults->findOrFail($id);
        $linkedTransactions = $this->financialTransactions->getByExamResultId((string) $exam->id);

        foreach ($linkedTransactions as $tx) {
            if ($this->cashClosings->existsForDate($tx->transaction_date->toDateString())) {
                throw ValidationException::withMessages([
                    'transaction_date' => ['Não é possível excluir este exame pois o caixa da data do recebimento já foi fechado.'],
                ]);
            }
        }

        $path = $exam->file_path;

        $deleted = DB::transaction(function () use ($exam, $linkedTransactions): bool {
            foreach ($linkedTransactions as $tx) {
                $this->financialTransactions->delete($tx);
            }

            QueueEntry::where('exam_result_id', $exam->id)->delete();

            return $this->examResults->delete($exam);
        });

        if ($deleted && $path) {
            Storage::disk(self::DISK)->delete($path);
        }

        if ($deleted) {
            $this->cache->bumpMany([
                DomainCache::DOMAIN_EXAMS,
                DomainCache::DOMAIN_FINANCE,
                DomainCache::DOMAIN_DASHBOARD,
                DomainCache::DOMAIN_QUEUE,
            ]);
        }

        return $deleted;
    }

    /**
     * Security rule: patients can only access their own released exams.
     * Records access timestamps (viewed_at, delivered_at, downloaded_at) and returns a 60s signed URL.
     *
     * @return array{url: string, expires_in_seconds: int, exam: ExamResult}
     */
    public function openFile(User $user, string $id, bool $download = false): array
    {
        $exam = $this->examResults->findOrFail($id)->load(['patient', 'doctor']);
        $this->authorizeAccess($user, $exam);

        if (! $exam->file_path) {
            throw ValidationException::withMessages([
                'file_path' => ['Este exame foi realizado e entregue presencialmente; não há arquivo digital anexado.'],
            ]);
        }

        $isPatientOwner = ! $user->isStaff() && ! $user->hasRole('medico');
        if ($isPatientOwner) {
            $updates = [];
            if ($exam->viewed_at === null) {
                $updates['viewed_at'] = now();
            }
            if ($exam->delivered_at === null) {
                $updates['delivered_at'] = now();
            }
            if ($download) {
                $updates['downloaded_at'] = now();
            }
            if ($updates !== []) {
                $exam = $this->examResults->update($exam, $updates)->load(['patient', 'doctor']);
            }
        }

        $options = $download
            ? ['ResponseContentDisposition' => 'attachment; filename="'.Str::slug($exam->title).'.'.pathinfo($exam->file_path, PATHINFO_EXTENSION).'"']
            : [];

        $url = Storage::disk(self::DISK)->temporaryUrl(
            $exam->file_path,
            now()->addSeconds(60),
            $options,
        );

        return [
            'url' => $url,
            'expires_in_seconds' => 60,
            'exam' => $exam,
        ];
    }

    private function authorizeAccess(User $user, ExamResult $exam): void
    {
        if ($user->isStaff() || $user->hasRole('medico')) {
            return;
        }

        $patient = $this->patients->findByUserId($user->id);
        if ($patient && $exam->patient_id === $patient->id && ! in_array($exam->status, ExamResult::PORTAL_HIDDEN_STATUSES, true)) {
            return;
        }

        throw new AuthorizationException('Você não tem permissão para acessar este exame.');
    }
}
