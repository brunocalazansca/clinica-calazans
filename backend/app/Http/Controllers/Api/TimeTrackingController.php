<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\TimeTracking\AdjustTimeEntryRequest;
use App\Http\Requests\TimeTracking\PunchClockRequest;
use App\Http\Resources\TimeEntryResource;
use App\Services\TimeTrackingService;
use App\Support\ApiResponse;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class TimeTrackingController extends Controller
{
    public function __construct(
        private readonly TimeTrackingService $timeTracking,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_TIME_TRACKING, DomainCache::DOMAIN_EMPLOYEES],
            'time_tracking.index',
            DomainCache::requestScope($request, ['employee_id', 'date', 'month'], $request->user()),
            function () use ($request): array {
                $paginator = $this->timeTracking->list(
                    $request->user(),
                    $request->only(['employee_id', 'date', 'month']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => TimeEntryResource::collection($paginator->items())->resolve($request),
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

    public function punch(PunchClockRequest $request): JsonResponse
    {
        $entry = $this->timeTracking->punch($request->user(), $request->validated('kind'));

        return ApiResponse::success(new TimeEntryResource($entry), 'Ponto registrado com sucesso.');
    }

    public function adjust(AdjustTimeEntryRequest $request): JsonResponse
    {
        $entry = $this->timeTracking->adjust($request->user(), $request->validated());

        return ApiResponse::success(new TimeEntryResource($entry), 'Ponto ajustado com sucesso.');
    }

    public function balances(Request $request): JsonResponse
    {
        return ApiResponse::success($this->timeTracking->balancesForUser($request->user()));
    }
}
