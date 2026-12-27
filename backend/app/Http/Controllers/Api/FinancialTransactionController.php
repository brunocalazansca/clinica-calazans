<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\StoreFinancialTransactionRequest;
use App\Http\Resources\FinancialTransactionResource;
use App\Services\FinancialTransactionService;
use App\Support\ApiResponse;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FinancialTransactionController extends Controller
{
    public function __construct(
        private readonly FinancialTransactionService $transactions,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_FINANCE, DomainCache::DOMAIN_PATIENTS],
            'finance.transactions.index',
            DomainCache::requestScope($request, ['q', 'date', 'category', 'payment', 'patient_id']),
            function () use ($request): array {
                $paginator = $this->transactions->list(
                    $request->only(['q', 'date', 'category', 'payment', 'patient_id']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => FinancialTransactionResource::collection($paginator->items())->resolve($request),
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

    public function show(Request $request, string $transaction): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_FINANCE, DomainCache::DOMAIN_PATIENTS],
            'finance.transactions.show',
            ['id' => $transaction],
            fn (): array => [
                'data' => (new FinancialTransactionResource($this->transactions->find($transaction)))->resolve($request),
            ],
        );
    }

    public function store(StoreFinancialTransactionRequest $request): JsonResponse
    {
        $created = $this->transactions->create($request->user(), $request->validated());

        if (is_array($created)) {
            return ApiResponse::created(
                FinancialTransactionResource::collection($created),
                'Recebimentos registrados com sucesso.',
            );
        }

        return ApiResponse::created(
            new FinancialTransactionResource($created),
            'Recebimento registrado com sucesso.',
        );
    }

    public function destroy(string $transaction): JsonResponse
    {
        $this->transactions->delete($transaction);

        return ApiResponse::success(null, 'Recebimento excluído com sucesso.');
    }
}
