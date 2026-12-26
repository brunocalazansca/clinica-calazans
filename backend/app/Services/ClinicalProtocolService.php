<?php

namespace App\Services;

use App\Models\ClinicalProtocol;
use App\Models\User;
use App\Repositories\Contracts\ClinicalProtocolRepositoryInterface;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;

class ClinicalProtocolService
{
    public function __construct(
        private readonly ClinicalProtocolRepositoryInterface $protocols,
    ) {}

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, ClinicalProtocol>
     */
    public function list(array $filters, int $perPage = 50): LengthAwarePaginator
    {
        return $this->protocols->paginate($filters, $perPage);
    }

    public function find(string $id): ClinicalProtocol
    {
        /** @var ClinicalProtocol $protocol */
        $protocol = $this->protocols->findOrFail($id);

        return $protocol->load('creator');
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function create(array $data, User $actor): ClinicalProtocol
    {
        $protocol = $this->protocols->create([
            'title' => $data['title'],
            'category' => $data['category'],
            'specialty' => $data['specialty'] ?? null,
            'content_template' => $data['content_template'],
            'active' => $data['active'] ?? true,
            'created_by' => $actor->id,
        ]);

        return $protocol->load('creator');
    }

    /**
     * @param  array<string, mixed>  $data
     */
    public function update(string $id, array $data): ClinicalProtocol
    {
        /** @var ClinicalProtocol $protocol */
        $protocol = $this->protocols->findOrFail($id);

        return $this->protocols->update($protocol, $data)->load('creator');
    }

    public function delete(string $id): void
    {
        $protocol = $this->protocols->findOrFail($id);
        $this->protocols->delete($protocol);
    }
}
