<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ClinicalProtocol\StoreClinicalProtocolRequest;
use App\Http\Requests\ClinicalProtocol\UpdateClinicalProtocolRequest;
use App\Http\Resources\ClinicalProtocolResource;
use App\Services\ClinicalProtocolService;
use App\Support\ApiResponse;
use App\Support\CacheKeys;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ClinicalProtocolController extends Controller
{
    public function __construct(
        private readonly ClinicalProtocolService $protocols,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            DomainCache::DOMAIN_PROTOCOLS,
            'protocols.index',
            DomainCache::requestScope($request, ['category', 'specialty', 'active', 'q']),
            function () use ($request): array {
                $paginator = $this->protocols->list(
                    $request->only(['category', 'specialty', 'active', 'q']),
                    (int) $request->integer('per_page', 50),
                );

                return [
                    'data' => ClinicalProtocolResource::collection($paginator->items())->resolve($request),
                    'meta' => [
                        'current_page' => $paginator->currentPage(),
                        'per_page' => $paginator->perPage(),
                        'total' => $paginator->total(),
                        'last_page' => $paginator->lastPage(),
                    ],
                ];
            },
            'OK',
            CacheKeys::TTL_PROTOCOLS,
        );
    }

    public function show(Request $request, string $protocol): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            DomainCache::DOMAIN_PROTOCOLS,
            'protocols.show',
            ['id' => $protocol],
            fn (): array => [
                'data' => (new ClinicalProtocolResource($this->protocols->find($protocol)))->resolve($request),
            ],
        );
    }

    public function store(StoreClinicalProtocolRequest $request): JsonResponse
    {
        $created = $this->protocols->create($request->validated(), $request->user());

        return ApiResponse::created(new ClinicalProtocolResource($created), 'Protocolo clínico criado com sucesso.');
    }

    public function update(UpdateClinicalProtocolRequest $request, string $protocol): JsonResponse
    {
        $updated = $this->protocols->update($protocol, $request->validated());

        return ApiResponse::success(new ClinicalProtocolResource($updated), 'Protocolo clínico atualizado.');
    }

    public function destroy(string $protocol): JsonResponse
    {
        $this->protocols->delete($protocol);

        return ApiResponse::success(null, 'Protocolo clínico excluído.');
    }
}
