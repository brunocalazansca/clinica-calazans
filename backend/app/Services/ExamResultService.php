<?php

namespace App\Services;

use App\Models\ExamResult;
use App\Models\User;
use App\Repositories\Contracts\DoctorRepositoryInterface;
use App\Repositories\Contracts\ExamResultRepositoryInterface;
use App\Repositories\Contracts\PatientRepositoryInterface;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\UploadedFile;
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
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, ExamResult>
     */
    public function list(User $user, array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        if (! $user->isStaff()) {
            if ($user->hasRole('medico')) {
                $doctor = $this->doctors->findByUserId($user->id);
                $filters['doctor_id'] = $doctor?->id ?? '00000000-0000-0000-0000-000000000000';
            } else {
                $patient = $this->patients->findByUserId($user->id);
                $filters['patient_id'] = $patient?->id ?? '00000000-0000-0000-0000-000000000000';
                $filters['exclude_in_analysis'] = true;
            }
        }

        return $this->examResults->paginate($filters, $perPage);
    }

    public function findForUser(User $user, string $id): ExamResult
    {
        $exam = $this->examResults->findOrFail($id)->load(['patient', 'doctor']);
        $this->authorizeAccess($user, $exam);

        return $exam;
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(User $user, array $data, ?UploadedFile $file = null): ExamResult
    {
        $uploadedPath = null;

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
        }

        $data['uploaded_by'] = $user->id;
        $status = (string) ($data['status'] ?? 'Em análise');
        $data['status'] = $status;

        if (in_array($status, ['Disponível', 'Entregue'], true) && empty($data['released_at'])) {
            $data['released_at'] = now();
        }
        if ($status === 'Entregue' && empty($data['delivered_at'])) {
            $data['delivered_at'] = now();
        }

        try {
            return $this->examResults->create($data)->load(['patient', 'doctor']);
        } catch (\Throwable $e) {
            if ($uploadedPath !== null) {
                Storage::disk(self::DISK)->delete($uploadedPath);
            }

            throw $e;
        }
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(string $id, array $data, ?UploadedFile $file = null): ExamResult
    {
        $exam = $this->examResults->findOrFail($id);
        $oldPath = $exam->file_path;
        $uploadedPath = null;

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

        $nextStatus = (string) ($data['status'] ?? $exam->status);
        if (in_array($nextStatus, ['Disponível', 'Entregue'], true) && $exam->released_at === null) {
            $data['released_at'] = now();
        }
        if ($nextStatus === 'Entregue' && $exam->delivered_at === null) {
            $data['delivered_at'] = now();
        }

        try {
            $updated = $this->examResults->update($exam, $data)->load(['patient', 'doctor']);
            if ($uploadedPath !== null && $oldPath !== null && $oldPath !== $uploadedPath) {
                Storage::disk(self::DISK)->delete($oldPath);
            }

            return $updated;
        } catch (\Throwable $e) {
            if ($uploadedPath !== null) {
                Storage::disk(self::DISK)->delete($uploadedPath);
            }

            throw $e;
        }
    }

    public function delete(string $id): bool
    {
        $exam = $this->examResults->findOrFail($id);
        $path = $exam->file_path;
        $deleted = $this->examResults->delete($exam);

        if ($deleted && $path) {
            Storage::disk(self::DISK)->delete($path);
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
                'file_path' => ['Este exame ainda não possui arquivo anexado.'],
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
        if ($user->isStaff()) {
            return;
        }

        if ($user->hasRole('medico')) {
            $doctor = $this->doctors->findByUserId($user->id);
            if ($doctor && $exam->doctor_id === $doctor->id) {
                return;
            }
        }

        $patient = $this->patients->findByUserId($user->id);
        if ($patient && $exam->patient_id === $patient->id && $exam->status !== 'Em análise') {
            return;
        }

        throw new AuthorizationException('Você não tem permissão para acessar este exame.');
    }
}
