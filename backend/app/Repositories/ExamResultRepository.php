<?php

namespace App\Repositories;

use App\Models\ExamResult;
use App\Repositories\Contracts\ExamResultRepositoryInterface;
use App\Support\SqlSanitizer;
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
        $with = [
            'patient:id,user_id,full_name,cpf,portal_password_encrypted',
            'patient.user:id,username',
            'doctor:id,full_name',
        ];

        if (! empty($filters['include_financial'])) {
            $with[] = 'financialTransactions:id,exam_result_id,exam_catalog_id,item_label,financial_category,payment_method,amount,transaction_date';
            $with[] = 'financialTransactions.examCatalog:id,name';
        }

        $query->with($with);

        if (! empty($filters['patient_id'])) {
            $query->where('patient_id', $filters['patient_id']);
        }

        if (! empty($filters['doctor_id'])) {
            $query->where('doctor_id', $filters['doctor_id']);
        }

        if (! empty($filters['exclude_in_analysis'])) {
            $query->whereNotIn('status', ExamResult::PORTAL_HIDDEN_STATUSES);
        }

        if (! empty($filters['category'])) {
            if (ExamResult::isUltrasoundCategory((string) $filters['category'])) {
                $query->whereIn('category', ['Ultrassonografia', 'Ultrassom']);
            } else {
                $query->where('category', $filters['category']);
            }
        }

        if (! empty($filters['status'])) {
            $statuses = array_values(array_filter(array_map('trim', explode(',', (string) $filters['status']))));
            if (count($statuses) === 1) {
                $query->where('status', $statuses[0]);
            } elseif (count($statuses) > 1) {
                $query->whereIn('status', $statuses);
            }
        }

        if (! empty($filters['exclude_status'])) {
            $excluded = array_values(array_filter(array_map('trim', explode(',', (string) $filters['exclude_status']))));
            if (count($excluded) === 1) {
                $query->where('status', '!=', $excluded[0]);
            } elseif (count($excluded) > 1) {
                $query->whereNotIn('status', $excluded);
            }
        }

        if (! empty($filters['date'])) {
            $this->whereDateColumn($query, 'exam_date', '=', (string) $filters['date']);
        }

        if (! empty($filters['q'])) {
            $term = SqlSanitizer::likePattern((string) $filters['q']);
            $query->where(function (Builder $q) use ($term): void {
                $q->whereRaw("LOWER(title) LIKE ? ESCAPE '!'", [$term])
                    ->orWhereHas('patient', fn (Builder $p) => $p->whereRaw("LOWER(full_name) LIKE ? ESCAPE '!'", [$term]));
            });
        }

        return $query->orderByDesc('exam_date')->orderByDesc('created_at');
    }

    public function countReleasedOnDate(string $date): int
    {
        $start = $date.' 00:00:00';
        $nextDay = date('Y-m-d', strtotime($date.' +1 day')).' 00:00:00';

        return $this->newQuery()
            ->whereIn('status', ExamResult::RELEASED_STATUSES)
            ->whereNotNull('released_at')
            ->where('released_at', '>=', $start)
            ->where('released_at', '<', $nextDay)
            ->count();
    }

    public function countInAnalysis(): int
    {
        return $this->newQuery()
            ->where('status', ExamResult::STATUS_IN_ANALYSIS)
            ->count();
    }

    public function summarizeDashboard(string $date): array
    {
        $start = $date.' 00:00:00';
        $nextDay = date('Y-m-d', strtotime($date.' +1 day')).' 00:00:00';
        $query = $this->newQuery();

        if ($query->getConnection()->getDriverName() === 'pgsql') {
            $row = $query
                ->selectRaw(
                    "COUNT(*) FILTER (WHERE status IN ('Entregue', 'Disponível') AND released_at >= ? AND released_at < ?) as released_on_date",
                    [$start, $nextDay],
                )
                ->selectRaw("COUNT(*) FILTER (WHERE status = 'Em análise') as in_analysis")
                ->first();
        } else {
            $row = $query
                ->selectRaw(
                    "COALESCE(SUM(CASE WHEN status IN ('Entregue', 'Disponível') AND released_at >= ? AND released_at < ? THEN 1 ELSE 0 END), 0) as released_on_date",
                    [$start, $nextDay],
                )
                ->selectRaw("COALESCE(SUM(CASE WHEN status = 'Em análise' THEN 1 ELSE 0 END), 0) as in_analysis")
                ->first();
        }

        return [
            'released_on_date' => (int) ($row?->getAttribute('released_on_date') ?? 0),
            'in_analysis' => (int) ($row?->getAttribute('in_analysis') ?? 0),
        ];
    }
}
