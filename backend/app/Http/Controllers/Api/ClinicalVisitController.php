<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\ClinicalVisit\StoreClinicalVisitRequest;
use App\Http\Requests\ClinicalVisit\UpdateClinicalVisitRequest;
use App\Http\Resources\ClinicalDocumentResource;
use App\Http\Resources\ClinicalVisitResource;
use App\Http\Resources\ExamResultResource;
use App\Http\Resources\PatientResource;
use App\Services\ClinicalVisitService;
use App\Support\ApiResponse;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ClinicalVisitController extends Controller
{
    public function __construct(
        private readonly ClinicalVisitService $visits,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_VISITS, DomainCache::DOMAIN_PATIENTS, DomainCache::DOMAIN_DOCTORS],
            'visits.index',
            DomainCache::requestScope($request, ['patient_id', 'doctor_id', 'status', 'date', 'q'], $request->user()),
            function () use ($request): array {
                $paginator = $this->visits->list(
                    $request->user(),
                    $request->only(['patient_id', 'doctor_id', 'status', 'date', 'q']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => ClinicalVisitResource::collection($paginator->items())->resolve($request),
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

    public function show(Request $request, string $visit): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_VISITS, DomainCache::DOMAIN_PATIENTS, DomainCache::DOMAIN_DOCTORS, DomainCache::DOMAIN_CLINICAL_DOCUMENTS],
            'visits.show',
            [
                'id' => $visit,
                'rbac' => DomainCache::userScope($request->user()),
            ],
            fn (): array => [
                'data' => (new ClinicalVisitResource($this->visits->findForUser($request->user(), $visit)))->resolve($request),
            ],
        );
    }

    public function store(StoreClinicalVisitRequest $request): JsonResponse
    {
        $created = $this->visits->create($request->user(), $request->validated());

        return ApiResponse::created(new ClinicalVisitResource($created), 'Atendimento registrado com sucesso.');
    }

    public function update(UpdateClinicalVisitRequest $request, string $visit): JsonResponse
    {
        $updated = $this->visits->update($request->user(), $visit, $request->validated());

        return ApiResponse::success(new ClinicalVisitResource($updated), 'Atendimento atualizado com sucesso.');
    }

    public function destroy(Request $request, string $visit): JsonResponse
    {
        $this->visits->delete($request->user(), $visit);

        return ApiResponse::success(null, 'Atendimento removido com sucesso.');
    }

    public function patientHistory(Request $request, string $patient): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [
                DomainCache::DOMAIN_PATIENTS,
                DomainCache::DOMAIN_VISITS,
                DomainCache::DOMAIN_CLINICAL_DOCUMENTS,
                DomainCache::DOMAIN_EXAMS,
                DomainCache::DOMAIN_DOCTORS,
            ],
            'patients.clinical_history',
            [
                'patient_id' => $patient,
                'rbac' => DomainCache::userScope($request->user()),
            ],
            function () use ($request, $patient): array {
                $history = $this->visits->patientHistory($request->user(), $patient);

                return [
                    'data' => [
                        'patient' => (new PatientResource($history['patient']))->resolve($request),
                        'visits' => ClinicalVisitResource::collection($history['visits'])->resolve($request),
                        'documents' => ClinicalDocumentResource::collection($history['documents'])->resolve($request),
                        'exams' => ExamResultResource::collection($history['exams'])->resolve($request),
                    ],
                ];
            },
        );
    }
}
