<?php

namespace App\Services;

use App\Models\ClinicalDocument;
use App\Models\ClinicalVisit;
use App\Models\DocumentReview;
use App\Models\User;
use App\Repositories\Contracts\DoctorRepositoryInterface;
use App\Repositories\Contracts\DocumentReviewRepositoryInterface;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Validation\ValidationException;

class ReviewService
{
    public function __construct(
        private readonly DocumentReviewRepositoryInterface $reviews,
        private readonly DoctorRepositoryInterface $doctors,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, DocumentReview>
     */
    public function list(array $filters, int $perPage = 25, ?User $actor = null): LengthAwarePaginator
    {
        if (! empty($filters['reviewable_type'])) {
            $filters['reviewable_type'] = self::resolveType((string) $filters['reviewable_type']);
        }

        if ($actor !== null && ! $actor->isStaff()) {
            $ownDoctor = $this->doctors->findByUserId($actor->id);
            $filters['scoped_doctor_id'] = $ownDoctor?->id ?? '00000000-0000-0000-0000-000000000000';
            $filters['scoped_reviewer_id'] = $actor->id;
        }

        return $this->reviews->paginate($filters, $perPage);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(array $data, User $actor): DocumentReview
    {
        $typeClass = self::resolveType((string) $data['reviewable_type']);
        /** @var ClinicalVisit|ClinicalDocument|null $target */
        $target = $typeClass::find($data['reviewable_id']);

        if (! $target) {
            throw ValidationException::withMessages([
                'reviewable_id' => ['Registro clínico não encontrado para revisão.'],
            ]);
        }

        if (! $actor->isStaff()) {
            $ownDoctor = $this->doctors->findByUserId($actor->id);
            if ($ownDoctor === null || $target->doctor_id !== $ownDoctor->id) {
                throw new AuthorizationException('Você só pode solicitar revisão para os seus próprios registros clínicos.');
            }
        }

        $review = $this->reviews->create([
            'reviewable_type' => $typeClass,
            'reviewable_id' => (string) $data['reviewable_id'],
            'reviewer_id' => $data['reviewer_id'] ?? $actor->id,
            'status' => 'pendente',
            'comments' => $data['comments'] ?? null,
        ]);

        return $review->load(['reviewer', 'reviewable']);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function decide(string $id, array $data, User $reviewer): DocumentReview
    {
        /** @var DocumentReview $review */
        $review = $this->reviews->findOrFail($id);

        if (! $reviewer->isStaff()) {
            $ownDoctor = $this->doctors->findByUserId($reviewer->id);
            $targetDoctorId = $review->reviewable?->doctor_id;
            $isDesignatedReviewer = $review->reviewer_id !== null && (int) $review->reviewer_id === (int) $reviewer->id;
            $isOwnerDoctor = $ownDoctor !== null && $targetDoctorId === $ownDoctor->id;

            if (! $isDesignatedReviewer && ! $isOwnerDoctor) {
                throw new AuthorizationException('Você não tem permissão para decidir esta revisão clínica.');
            }
        }

        $status = (string) $data['status'];

        $updated = $this->reviews->update($review, [
            'reviewer_id' => $reviewer->id,
            'status' => $status,
            'comments' => $data['comments'] ?? $review->comments,
            'reviewed_at' => now(),
        ]);

        if ($updated->reviewable instanceof ClinicalVisit && $status === 'correcao_solicitada') {
            $updated->reviewable->update(['status' => 'em_revisao']);
        }

        return $updated->load(['reviewer', 'reviewable']);
    }

    public static function resolveType(string $input): string
    {
        return match (strtolower(trim($input))) {
            'visit', 'clinical_visit', strtolower(ClinicalVisit::class) => ClinicalVisit::class,
            'document', 'clinical_document', strtolower(ClinicalDocument::class) => ClinicalDocument::class,
            default => throw ValidationException::withMessages([
                'reviewable_type' => ['Tipo de registro inválido. Use "visit" ou "document".'],
            ]),
        };
    }
}
