<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\SalaryAdvance\DecideSalaryAdvanceRequest;
use App\Http\Requests\SalaryAdvance\StoreSalaryAdvanceRequest;
use App\Http\Resources\SalaryAdvanceResource;
use App\Services\SalaryAdvanceService;
use App\Support\ApiResponse;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SalaryAdvanceController extends Controller
{
    public function __construct(
        private readonly SalaryAdvanceService $advances,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_SALARY_ADVANCES, DomainCache::DOMAIN_EMPLOYEES],
            'salary_advances.index',
            DomainCache::requestScope($request, ['employee_id', 'status', 'month'], $request->user()),
            function () use ($request): array {
                $paginator = $this->advances->list(
                    $request->user(),
                    $request->only(['employee_id', 'status', 'month']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => SalaryAdvanceResource::collection($paginator->items())->resolve($request),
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

    public function summary(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'month' => ['nullable', 'regex:/^\d{4}-\d{2}$/'],
        ]);

        $month = $validated['month'] ?? now(config('app.timezone'))->format('Y-m');

        return ApiResponse::success($this->advances->monthlySummary($request->user(), $month));
    }

    public function store(StoreSalaryAdvanceRequest $request): JsonResponse
    {
        $advance = $this->advances->request($request->user(), $request->validated());

        return ApiResponse::created(
            new SalaryAdvanceResource($advance),
            'Solicitação de vale registrada com sucesso.',
        );
    }

    public function decide(DecideSalaryAdvanceRequest $request, string $advance): JsonResponse
    {
        $updated = $this->advances->decide(
            $request->user(),
            $advance,
            $request->validated('status'),
        );

        return ApiResponse::success(
            new SalaryAdvanceResource($updated),
            'Status do vale atualizado com sucesso.',
        );
    }

    public function destroy(string $advance): JsonResponse
    {
        $this->advances->delete($advance);

        return ApiResponse::success(null, 'Solicitação de vale excluída com sucesso.');
    }
}
