<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\StoreFinancialTransactionRequest;
use App\Http\Resources\FinancialTransactionResource;
use App\Services\FinancialTransactionService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class FinancialTransactionController extends Controller
{
    public function __construct(
        private readonly FinancialTransactionService $transactions,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->transactions->list(
            $request->only(['q', 'date', 'category', 'payment', 'patient_id']),
            (int) $request->integer('per_page', 25),
        );

        return ApiResponse::success(
            FinancialTransactionResource::collection($paginator->items()),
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

    public function show(string $transaction): JsonResponse
    {
        return ApiResponse::success(
            new FinancialTransactionResource($this->transactions->find($transaction)),
        );
    }

    public function store(StoreFinancialTransactionRequest $request): JsonResponse
    {
        $created = $this->transactions->create($request->user(), $request->validated());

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
