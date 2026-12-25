<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Finance\StoreExamCatalogRequest;
use App\Http\Requests\Finance\UpdateExamCatalogRequest;
use App\Http\Resources\ExamCatalogResource;
use App\Services\ExamCatalogService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ExamCatalogController extends Controller
{
    public function __construct(
        private readonly ExamCatalogService $catalog,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->catalog->list(
            $request->only(['q', 'category', 'active']),
            (int) $request->integer('per_page', 25),
        );

        return ApiResponse::success(
            ExamCatalogResource::collection($paginator->items()),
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

    public function show(string $catalog): JsonResponse
    {
        return ApiResponse::success(new ExamCatalogResource($this->catalog->find($catalog)));
    }

    public function store(StoreExamCatalogRequest $request): JsonResponse
    {
        $created = $this->catalog->create($request->validated());

        return ApiResponse::created(new ExamCatalogResource($created), 'Procedimento cadastrado com sucesso.');
    }

    public function update(UpdateExamCatalogRequest $request, string $catalog): JsonResponse
    {
        $updated = $this->catalog->update($catalog, $request->validated());

        return ApiResponse::success(new ExamCatalogResource($updated), 'Procedimento atualizado com sucesso.');
    }

    public function destroy(string $catalog): JsonResponse
    {
        $this->catalog->delete($catalog);

        return ApiResponse::success(null, 'Procedimento excluído com sucesso.');
    }
}
