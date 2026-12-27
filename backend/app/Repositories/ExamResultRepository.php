<?php

namespace App\Repositories;

use App\Models\ExamResult;
use App\Repositories\Contracts\ExamResultRepositoryInterface;
use Illuminate\Database\Eloquent\Builder;

/**
 * @extends EloquentBaseRepository<ExamResult>
 */
class ExamResultRepository extends EloquentBaseRepository implements ExamResultRepositoryInterface
{
    public function __construct(ExamResult $model)
    {
        parent::__construct($model);
    }

    protected function applyFilters(Builder $query, array $filters): Builder
    {
        $query->with(['patient.user', 'doctor']);

        if (! empty($filters['patient_id'])) {
            $query->where('patient_id', $filters['patient_id']);
        }

        if (! empty($filters['doctor_id'])) {
            $query->where('doctor_id', $filters['doctor_id']);
        }

        if (! empty($filters['exclude_in_analysis'])) {
            $query->where('status', '!=', 'Em análise');
        }

        if (! empty($filters['category'])) {
            if ($filters['category'] === 'Ultrassonografia') {
                $query->whereIn('category', ['Ultrassonografia', 'Ultrassom']);
            } else {
                $query->where('category', $filters['category']);
            }
        }

        if (! empty($filters['status'])) {
            $query->where('status', $filters['status']);
        }

        if (! empty($filters['date'])) {
            $this->whereDateColumn($query, 'exam_date', '=', (string) $filters['date']);
        }

        if (! empty($filters['q'])) {
            $term = '%'.strtolower((string) $filters['q']).'%';
            $query->where(function (Builder $q) use ($term): void {
                $q->whereRaw('LOWER(title) LIKE ?', [$term])
                    ->orWhereHas('patient', fn (Builder $p) => $p->whereRaw('LOWER(full_name) LIKE ?', [$term]));
            });
        }

        return $query->orderByDesc('exam_date')->orderByDesc('created_at');
    }

    public function countReleasedOnDate(string $date): int
    {
        $start = $date.' 00:00:00';
        $nextDay = date('Y-m-d', strtotime($date.' +1 day')).' 00:00:00';

        return $this->newQuery()
            ->whereNotNull('released_at')
            ->where('released_at', '>=', $start)
            ->where('released_at', '<', $nextDay)
            ->count();
    }

    public function countInAnalysis(): int
    {
        return $this->newQuery()
            ->where('status', 'Em análise')
            ->count();
    }
}
