<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ClinicalProtocol\StoreClinicalProtocolRequest;
use App\Http\Requests\ClinicalProtocol\UpdateClinicalProtocolRequest;
use App\Http\Resources\ClinicalProtocolResource;
use App\Services\ClinicalProtocolService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ClinicalProtocolController extends Controller
{
    public function __construct(
        private readonly ClinicalProtocolService $protocols,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->protocols->list(
            $request->only(['category', 'specialty', 'active', 'q']),
            (int) $request->integer('per_page', 50),
        );

        return ApiResponse::success(
            ClinicalProtocolResource::collection($paginator->items()),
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

    public function show(string $protocol): JsonResponse
    {
        return ApiResponse::success(new ClinicalProtocolResource($this->protocols->find($protocol)));
    }

    public function store(StoreClinicalProtocolRequest $request): JsonResponse
    {
        $created = $this->protocols->create($request->validated(), $request->user());

        return ApiResponse::created(new ClinicalProtocolResource($created), 'Protocolo clínico criado com sucesso.');
    }

    public function update(UpdateClinicalProtocolRequest $request, string $protocol): JsonResponse
    {
        $updated = $this->protocols->update($protocol, $request->validated());

        return ApiResponse::success(new ClinicalProtocolResource($updated), 'Protocolo clínico atualizado.');
    }

    public function destroy(string $protocol): JsonResponse
    {
        $this->protocols->delete($protocol);

        return ApiResponse::success(null, 'Protocolo clínico excluído.');
    }
}
