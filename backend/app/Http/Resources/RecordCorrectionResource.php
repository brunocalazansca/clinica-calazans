<?php

namespace App\Http\Resources;

use App\Models\ClinicalDocument;
use App\Models\ClinicalVisit;
use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

/**
 * @mixin \App\Models\RecordCorrection
 */
class RecordCorrectionResource extends JsonResource
{
    /**
     * @return array<string, mixed>
     */
    public function toArray(Request $request): array
    {
        $shortType = match ($this->correctable_type) {
            ClinicalVisit::class => 'visit',
            ClinicalDocument::class => 'document',
            default => $this->correctable_type,
        };

        return [
            'id' => $this->id,
            'correctable_type' => $shortType,
            'correctable_id' => $this->correctable_id,
            'correctable_label' => $this->whenLoaded('correctable', function () {
                if ($this->correctable instanceof ClinicalDocument) {
                    return $this->correctable->title;
                }
                if ($this->correctable instanceof ClinicalVisit) {
                    return 'Prontuário · '.$this->correctable->visit_date?->format('d/m/Y');
                }

                return null;
            }),
            'requested_by' => $this->requested_by,
            'requested_by_name' => $this->whenLoaded('requester', fn () => $this->requester?->name),
            'reason' => $this->reason,
            'previous_snapshot' => $this->previous_snapshot,
            'new_snapshot' => $this->new_snapshot,
            'applied_by' => $this->applied_by,
            'applied_by_name' => $this->whenLoaded('applier', fn () => $this->applier?->name),
            'applied_at' => $this->applied_at?->toIso8601String(),
            'created_at' => $this->created_at?->toIso8601String(),
        ];
    }
}
