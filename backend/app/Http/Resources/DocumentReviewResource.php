<?php

namespace App\Http\Resources;

use App\Models\ClinicalDocument;
use App\Models\ClinicalVisit;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\DocumentReview
 */
class DocumentReviewResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $shortType = match ($this->reviewable_type) {
            ClinicalVisit::class => 'visit',
            ClinicalDocument::class => 'document',
            default => $this->reviewable_type,
        };

        return [
            'id' => $this->id,
            'reviewable_type' => $shortType,
            'reviewable_id' => $this->reviewable_id,
            'reviewable_label' => $this->whenLoaded('reviewable', function () {
                if ($this->reviewable instanceof ClinicalDocument) {
                    return $this->reviewable->title;
                }
                if ($this->reviewable instanceof ClinicalVisit) {
                    return 'Prontuário · '.$this->reviewable->visit_date?->format('d/m/Y');
                }

                return null;
            }),
            'reviewer_id' => $this->reviewer_id,
            'reviewer_name' => $this->whenLoaded('reviewer', fn () => $this->reviewer?->name),
            'status' => $this->status,
            'comments' => $this->comments,
            'reviewed_at' => $this->reviewed_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
