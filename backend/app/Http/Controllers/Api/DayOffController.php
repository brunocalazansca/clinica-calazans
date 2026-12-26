<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\DayOff\DecideDayOffRequest;
use App\Http\Requests\DayOff\StoreDayOffRequest;
use App\Http\Resources\EmployeeDayOffResource;
use App\Services\DayOffService;
use App\Support\ApiResponse;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DayOffController extends Controller
{
    public function __construct(
        private readonly DayOffService $dayOffService,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_DAYS_OFF, DomainCache::DOMAIN_EMPLOYEES],
            'days_off.index',
            DomainCache::requestScope($request, ['employee_id', 'status', 'date', 'month'], $request->user()),
            function () use ($request): array {
                $paginator = $this->dayOffService->list(
                    $request->user(),
                    $request->only(['employee_id', 'status', 'date', 'month']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => EmployeeDayOffResource::collection($paginator->items())->resolve($request),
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

    public function calendar(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'month' => ['nullable', 'regex:/^\d{4}-\d{2}$/'],
        ]);

        $month = $validated['month'] ?? now(config('app.timezone'))->format('Y-m');

        return ApiResponse::success($this->dayOffService->monthlyCalendar($month));
    }

    public function store(StoreDayOffRequest $request): JsonResponse
    {
        $dayOff = $this->dayOffService->schedule($request->user(), $request->validated());

        return ApiResponse::created(
            new EmployeeDayOffResource($dayOff),
            'Solicitação de folga registrada com sucesso.',
        );
    }

    public function decide(DecideDayOffRequest $request, string $dayOff): JsonResponse
    {
        $validated = $request->validated();
        $updated = $this->dayOffService->decide(
            $request->user(),
            $dayOff,
            $validated['status'],
            $validated['notes'] ?? null,
        );

        return ApiResponse::success(
            new EmployeeDayOffResource($updated),
            'Status da folga atualizado com sucesso.',
        );
    }

    public function destroy(string $dayOff): JsonResponse
    {
        $this->dayOffService->delete($dayOff);

        return ApiResponse::success(null, 'Folga excluída com sucesso.');
    }
}
