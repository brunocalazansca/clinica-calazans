<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Correction\StoreRecordCorrectionRequest;
use App\Http\Resources\RecordCorrectionResource;
use App\Services\CorrectionService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class RecordCorrectionController extends Controller
{
    public function __construct(
        private readonly CorrectionService $corrections,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->corrections->list(
            $request->only(['correctable_type', 'correctable_id', 'pending']),
            (int) $request->integer('per_page', 25),
        );

        return ApiResponse::success(
            RecordCorrectionResource::collection($paginator->items()),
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
