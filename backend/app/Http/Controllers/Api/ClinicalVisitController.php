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
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ClinicalVisitController extends Controller
{
    public function __construct(
        private readonly ClinicalVisitService $visits,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->visits->list(
            $request->only(['patient_id', 'doctor_id', 'status', 'date', 'q']),
            (int) $request->integer('per_page', 25),
        );

        return ApiResponse::success(
            ClinicalVisitResource::collection($paginator->items()),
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

    public function show(string $visit): JsonResponse
    {
        return ApiResponse::success(new ClinicalVisitResource($this->visits->find($visit)));
    }

    public function store(StoreClinicalVisitRequest $request): JsonResponse
    {
        $created = $this->visits->create($request->validated());

        return ApiResponse::created(new ClinicalVisitResource($created), 'Atendimento registrado com sucesso.');
    }

    public function update(UpdateClinicalVisitRequest $request, string $visit): JsonResponse
    {
        $updated = $this->visits->update($visit, $request->validated());

        return ApiResponse::success(new ClinicalVisitResource($updated), 'Atendimento atualizado com sucesso.');
    }

    public function destroy(string $visit): JsonResponse
    {
        $this->visits->delete($visit);

        return ApiResponse::success(null, 'Atendimento removido com sucesso.');
    }

    public function patientHistory(string $patient): JsonResponse
    {
        $history = $this->visits->patientHistory($patient);

        return ApiResponse::success([
            'patient' => new PatientResource($history['patient']),
            'visits' => ClinicalVisitResource::collection($history['visits']),
            'documents' => ClinicalDocumentResource::collection($history['documents']),
            'exams' => ExamResultResource::collection($history['exams']),
        ]);
    }
}
