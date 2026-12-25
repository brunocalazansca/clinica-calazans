<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\StoreCashClosingRequest;
use App\Http\Resources\CashClosingResource;
use App\Services\CashClosingService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class CashClosingController extends Controller
{
    public function __construct(
        private readonly CashClosingService $cashClosings,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->cashClosings->list(
            $request->only(['date', 'month']),
            (int) $request->integer('per_page', 25),
        );

        return ApiResponse::success(
            CashClosingResource::collection($paginator->items()),
            'OK',
            200,
            [
                'current_page' => $paginator->currentPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'last_page' => $paginator->lastPage(),
            ],
        );
    }

    public function show(string $closing): JsonResponse
    {
        return ApiResponse::success(new CashClosingResource($this->cashClosings->find($closing)));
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
        return ApiResponse::success($this->cashClosings->report($closing));
    }
}
