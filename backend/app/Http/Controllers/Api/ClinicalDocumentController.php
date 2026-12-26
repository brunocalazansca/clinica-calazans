<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ClinicalDocument\StoreClinicalDocumentRequest;
use App\Http\Requests\ClinicalDocument\UpdateClinicalDocumentRequest;
use App\Http\Resources\ClinicalDocumentResource;
use App\Services\ClinicalDocumentService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ClinicalDocumentController extends Controller
{
    public function __construct(
        private readonly ClinicalDocumentService $documents,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->documents->list(
            $request->only(['patient_id', 'visit_id', 'doctor_id', 'type', 'q']),
            (int) $request->integer('per_page', 25),
        );

        return ApiResponse::success(
            ClinicalDocumentResource::collection($paginator->items()),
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

    public function show(string $document): JsonResponse
    {
        return ApiResponse::success(new ClinicalDocumentResource($this->documents->find($document)));
    }

    public function store(StoreClinicalDocumentRequest $request): JsonResponse
    {
        $created = $this->documents->create($request->validated(), $request->user());

        return ApiResponse::created(new ClinicalDocumentResource($created), 'Documento clínico emitido com sucesso.');
    }

    public function update(UpdateClinicalDocumentRequest $request, string $document): JsonResponse
    {
        $updated = $this->documents->update($document, $request->validated());

        return ApiResponse::success(new ClinicalDocumentResource($updated), 'Documento clínico atualizado.');
    }

    public function destroy(string $document): JsonResponse
    {
        $this->documents->delete($document);

        return ApiResponse::success(null, 'Documento clínico removido.');
    }

    public function pdfPayload(string $document): JsonResponse
    {
        return ApiResponse::success($this->documents->pdfPayload($document));
    }
}
