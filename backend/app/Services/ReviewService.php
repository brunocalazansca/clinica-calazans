<?php

namespace App\Services;

use App\Models\ClinicalDocument;
use App\Models\ClinicalVisit;
use App\Models\DocumentReview;
use App\Models\User;
use App\Repositories\Contracts\DocumentReviewRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Validation\ValidationException;

class ReviewService
{
    public function __construct(
        private readonly DocumentReviewRepositoryInterface $reviews,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, DocumentReview>
     */
    public function list(array $filters, int $perPage = 25): LengthAwarePaginator
    {
        if (! empty($filters['reviewable_type'])) {
            $filters['reviewable_type'] = self::resolveType((string) $filters['reviewable_type']);
        }

        return $this->reviews->paginate($filters, $perPage);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(array $data, User $actor): DocumentReview
    {
        $typeClass = self::resolveType((string) $data['reviewable_type']);
        $target = $typeClass::find($data['reviewable_id']);

        if (! $target) {
            throw ValidationException::withMessages([
                'reviewable_id' => ['Registro clínico não encontrado para revisão.'],
            ]);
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
