<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\StoreExamCatalogRequest;
use App\Http\Requests\Finance\UpdateExamCatalogRequest;
use App\Http\Resources\ExamCatalogResource;
use App\Services\ExamCatalogService;
use App\Support\ApiResponse;
use App\Support\CacheKeys;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ExamCatalogController extends Controller
{
    public function __construct(
        private readonly ExamCatalogService $catalog,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            DomainCache::DOMAIN_FINANCE,
            'finance.catalog.index',
            DomainCache::requestScope($request, ['q', 'category', 'financial_category', 'active']),
            function () use ($request): array {
                $paginator = $this->catalog->list(
                    $request->only(['q', 'category', 'financial_category', 'active']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => ExamCatalogResource::collection($paginator->items())->resolve($request),
                    'meta' => [
                        'current_page' => $paginator->currentPage(),
                        'per_page' => $paginator->perPage(),
                        'total' => $paginator->total(),
                        'last_page' => $paginator->lastPage(),
                    ],
                ];
            },
            'OK',
            CacheKeys::TTL_EXAM_CATALOG,
        );
    }

    public function show(Request $request, string $catalog): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            DomainCache::DOMAIN_FINANCE,
            'finance.catalog.show',
            ['id' => $catalog],
            fn (): array => [
                'data' => (new ExamCatalogResource($this->catalog->find($catalog)))->resolve($request),
            ],
        );
    }

    public function store(StoreExamCatalogRequest $request): JsonResponse
    {
        $created = $this->catalog->create($request->validated());

        return ApiResponse::created(new ExamCatalogResource($created), 'Procedimento cadastrado com sucesso.');
    }

    public function update(UpdateExamCatalogRequest $request, string $catalog): JsonResponse
    {
        $updated = $this->catalog->update($catalog, $request->validated());

        return ApiResponse::success(new ExamCatalogResource($updated), 'Procedimento atualizado com sucesso.');
    }

    public function destroy(string $catalog): JsonResponse
    {
        $this->catalog->delete($catalog);

        return ApiResponse::success(null, 'Procedimento excluído com sucesso.');
    }
}
