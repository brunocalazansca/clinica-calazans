<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\StoreCashClosingRequest;
use App\Http\Resources\CashClosingResource;
use App\Services\CashClosingService;
use App\Support\ApiResponse;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CashClosingController extends Controller
{
    public function __construct(
        private readonly CashClosingService $cashClosings,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            DomainCache::DOMAIN_CASH_CLOSINGS,
            'finance.cash_closings.index',
            DomainCache::requestScope($request, ['date', 'month']),
            function () use ($request): array {
                $paginator = $this->cashClosings->list(
                    $request->only(['date', 'month']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => CashClosingResource::collection($paginator->items())->resolve($request),
                    'meta' => [
                        'current_page' => $paginator->currentPage(),
                        'per_page' => $paginator->perPage(),
                        'total' => $paginator->total(),
                        'last_page' => $paginator->lastPage(),
                    ],
                ];
            },
        );
    }

    public function show(Request $request, string $closing): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            DomainCache::DOMAIN_CASH_CLOSINGS,
            'finance.cash_closings.show',
            ['id' => $closing],
            fn (): array => [
                'data' => (new CashClosingResource($this->cashClosings->find($closing)))->resolve($request),
            ],
        );
    }

    public function store(StoreCashClosingRequest $request): JsonResponse
    {
        $closing = $this->cashClosings->close($request->user(), $request->validated());

        return ApiResponse::created(
            new CashClosingResource($closing),
            'Fechamento de caixa concluído com sucesso.',
        );
    }

    public function report(string $closing): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_CASH_CLOSINGS, DomainCache::DOMAIN_FINANCE, DomainCache::DOMAIN_PATIENTS],
            'finance.cash_closings.report',
            ['id' => $closing],
            fn (): array => [
                'data' => $this->cashClosings->report($closing),
            ],
        );
    }
}
