<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Review\DecideDocumentReviewRequest;
use App\Http\Requests\Review\StoreDocumentReviewRequest;
use App\Http\Resources\DocumentReviewResource;
use App\Services\ReviewService;
use App\Support\ApiResponse;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DocumentReviewController extends Controller
{
    public function __construct(
        private readonly ReviewService $reviews,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_REVIEWS, DomainCache::DOMAIN_VISITS, DomainCache::DOMAIN_CLINICAL_DOCUMENTS],
            'reviews.index',
            DomainCache::requestScope($request, ['status', 'reviewable_type', 'reviewable_id'], $request->user()),
            function () use ($request): array {
                $paginator = $this->reviews->list(
                    $request->only(['status', 'reviewable_type', 'reviewable_id']),
                    (int) $request->integer('per_page', 25),
                    $request->user(),
                );

                return [
                    'data' => DocumentReviewResource::collection($paginator->items())->resolve($request),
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

    public function store(StoreDocumentReviewRequest $request): JsonResponse
    {
        $review = $this->reviews->create($request->validated(), $request->user());

        return ApiResponse::created(new DocumentReviewResource($review), 'Revisão solicitada com sucesso.');
    }

    public function decide(DecideDocumentReviewRequest $request, string $review): JsonResponse
    {
        $updated = $this->reviews->decide($review, $request->validated(), $request->user());

        return ApiResponse::success(new DocumentReviewResource($updated), 'Revisão registrada com sucesso.');
    }
}
