<?php

namespace App\Repositories;

use App\Repositories\Contracts\BaseRepositoryInterface;
use App\Support\SqlSanitizer;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Collection;
use Illuminate\Database\Eloquent\Model;

/**
 * @template TModel of Model
 *
 * @implements BaseRepositoryInterface<TModel>
 */
abstract class EloquentBaseRepository implements BaseRepositoryInterface
{
    /**
     * @param  TModel  $model
     */
    public function __construct(protected Model $model) {}

    /**
     * @return Builder<TModel>
     */
    protected function newQuery(): Builder
    {
        return $this->model->newQuery();
    }

    /**
     * @param  Builder<TModel>  $query
     * @param  array<string, mixed>  $filters
     * @return Builder<TModel>
     */
    protected function applyFilters(Builder $query, array $filters): Builder
    {
        return $query;
    }

    /**
     * Applies a sargable date comparison on PostgreSQL (preserving B-Tree indexes on DATE columns)
     * while remaining compatible with SQLite date string storage in tests.
     *
     * @param  Builder<TModel>  $query
     * @return Builder<TModel>
     */
    protected function whereDateColumn(Builder $query, string $column, string $operator, string $value): Builder
    {
        if ($query->getConnection()->getDriverName() === 'pgsql') {
            return $query->where($column, $operator, $value);
        }

        return $query->whereDate($column, $operator, $value);
    }

    /**
     * Applies a sargable inclusive date range filter on DATE columns.
     *
     * @param  Builder<TModel>  $query
     * @return Builder<TModel>
     */
    protected function whereDateBetween(Builder $query, string $column, string $startDate, string $endDate): Builder
    {
        if ($query->getConnection()->getDriverName() === 'pgsql') {
            return $query->whereBetween($column, [$startDate, $endDate]);
        }

        return $query->whereDate($column, '>=', $startDate)
            ->whereDate($column, '<=', $endDate);
    }

    /**
     * Applies a safe, wildcard-escaped case-insensitive LIKE predicate with explicit ESCAPE '!'.
     * `$columnSql` must always be a static internal SQL expression (never user input).
     *
     * @param  Builder<TModel>  $query
     * @return Builder<TModel>
     */
    protected function whereLowerLike(Builder $query, string $columnSql, string $pattern, bool $or = false): Builder
    {
        $sql = sprintf("LOWER(%s) LIKE ? ESCAPE '%s'", $columnSql, SqlSanitizer::LIKE_ESCAPE_CHAR);

        return $or
            ? $query->orWhereRaw($sql, [$pattern])
            : $query->whereRaw($sql, [$pattern]);
    }

    /**
     * Applies a strictly whitelisted ORDER BY clause from optional `sort_by` / `sort_dir` filters.
     *
     * @param  Builder<TModel>  $query
     * @param  array<string, mixed>  $filters
     * @param  list<string>  $allowedColumns
     * @return Builder<TModel>
     */
    protected function applySafeSort(
        Builder $query,
        array $filters,
        array $allowedColumns,
        string $defaultColumn,
        string $defaultDir = 'asc',
    ): Builder {
        [$column, $direction] = SqlSanitizer::resolveSort(
            $allowedColumns,
            isset($filters['sort_by']) ? (string) $filters['sort_by'] : null,
            isset($filters['sort_dir']) ? (string) $filters['sort_dir'] : null,
            $defaultColumn,
            $defaultDir,
        );

        return $query->orderBy($column, $direction);
    }

    public function paginate(array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        $query = $this->applyFilters($this->newQuery(), $filters);

        return $query->paginate(SqlSanitizer::clampPerPage($perPage));
    }

    public function all(): Collection
    {
        return $this->newQuery()->get();
    }

    public function find(string|int $id): ?Model
    {
        return $this->newQuery()->find($id);
    }

    public function findOrFail(string|int $id): Model
    {
        return $this->newQuery()->findOrFail($id);
    }

    public function create(array $data): Model
    {
        return $this->newQuery()->create($data);
    }

    public function update(Model $model, array $data): Model
    {
        $model->fill($data);
        $model->save();

        return $model->refresh();
    }

    public function delete(Model $model): bool
    {
        return (bool) $model->delete();
    }
}
