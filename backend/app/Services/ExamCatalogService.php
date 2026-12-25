<?php

namespace App\Services;

use App\Models\ExamCatalog;
use App\Repositories\Contracts\ExamCatalogRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;

class ExamCatalogService
{
    public function __construct(
        private readonly ExamCatalogRepositoryInterface $catalog,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, ExamCatalog>
     */
    public function list(array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        return $this->catalog->paginate($filters, $perPage);
    }

    public function find(string $id): ExamCatalog
    {
        return $this->catalog->findOrFail($id);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(array $data): ExamCatalog
    {
        return $this->catalog->create($data);
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(string $id, array $data): ExamCatalog
    {
        $item = $this->catalog->findOrFail($id);

        return $this->catalog->update($item, $data);
    }

    public function delete(string $id): bool
    {
        $item = $this->catalog->findOrFail($id);

        return $this->catalog->delete($item);
    }
}
