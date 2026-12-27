<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ClinicalDocument\StoreClinicalDocumentRequest;
use App\Http\Requests\ClinicalDocument\UpdateClinicalDocumentRequest;
use App\Http\Resources\ClinicalDocumentResource;
use App\Services\ClinicalDocumentService;
use App\Support\ApiResponse;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ClinicalDocumentController extends Controller
{
    public function __construct(
        private readonly ClinicalDocumentService $documents,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_CLINICAL_DOCUMENTS, DomainCache::DOMAIN_PATIENTS, DomainCache::DOMAIN_DOCTORS],
            'clinical_documents.index',
            DomainCache::requestScope($request, ['patient_id', 'visit_id', 'doctor_id', 'type', 'q'], $request->user()),
            function () use ($request): array {
                $paginator = $this->documents->list(
                    $request->user(),
                    $request->only(['patient_id', 'visit_id', 'doctor_id', 'type', 'q']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => ClinicalDocumentResource::collection($paginator->items())->resolve($request),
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

    public function show(Request $request, string $document): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_CLINICAL_DOCUMENTS, DomainCache::DOMAIN_PATIENTS, DomainCache::DOMAIN_DOCTORS],
            'clinical_documents.show',
            [
                'id' => $document,
                'rbac' => DomainCache::userScope($request->user()),
            ],
            fn (): array => [
                'data' => (new ClinicalDocumentResource($this->documents->findForUser($request->user(), $document)))->resolve($request),
            ],
        );
    }

    public function store(StoreClinicalDocumentRequest $request): JsonResponse
    {
        $created = $this->documents->create($request->validated(), $request->user());

        return ApiResponse::created(new ClinicalDocumentResource($created), 'Documento clínico emitido com sucesso.');
    }

    public function update(UpdateClinicalDocumentRequest $request, string $document): JsonResponse
    {
        $updated = $this->documents->update($request->user(), $document, $request->validated());

        return ApiResponse::success(new ClinicalDocumentResource($updated), 'Documento clínico atualizado.');
    }

    public function destroy(Request $request, string $document): JsonResponse
    {
        $this->documents->delete($request->user(), $document);

        return ApiResponse::success(null, 'Documento clínico removido.');
    }

    public function pdfPayload(Request $request, string $document): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_CLINICAL_DOCUMENTS, DomainCache::DOMAIN_PATIENTS, DomainCache::DOMAIN_DOCTORS],
            'clinical_documents.pdf_payload',
            [
                'id' => $document,
                'rbac' => DomainCache::userScope($request->user()),
            ],
            fn (): array => [
                'data' => $this->documents->pdfPayload($request->user(), $document),
            ],
        );
    }
}
