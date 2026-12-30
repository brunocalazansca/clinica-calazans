<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Correction\StoreRecordCorrectionRequest;
use App\Http\Resources\RecordCorrectionResource;
use App\Services\CorrectionService;
use App\Support\ApiResponse;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class RecordCorrectionController extends Controller
{
    public function __construct(
        private readonly CorrectionService $corrections,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_CORRECTIONS, DomainCache::DOMAIN_VISITS, DomainCache::DOMAIN_CLINICAL_DOCUMENTS],
            'corrections.index',
            DomainCache::requestScope($request, ['correctable_type', 'correctable_id', 'pending'], $request->user()),
            function () use ($request): array {
                $paginator = $this->corrections->list(
                    $request->only(['correctable_type', 'correctable_id', 'pending']),
                    (int) $request->integer('per_page', 25),
                    $request->user(),
                );

                return [
                    'data' => RecordCorrectionResource::collection($paginator->items())->resolve($request),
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

    public function store(StoreRecordCorrectionRequest $request): JsonResponse
    {
        $correction = $this->corrections->create($request->validated(), $request->user());

        return ApiResponse::created(new RecordCorrectionResource($correction), 'Correção auditada registrada com sucesso.');
    }

    public function apply(Request $request, string $correction): JsonResponse
    {
        $applied = $this->corrections->apply($correction, $request->user());

        return ApiResponse::success(new RecordCorrectionResource($applied), 'Correção aplicada ao registro.');
    }
}
