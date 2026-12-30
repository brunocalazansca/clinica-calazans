<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Patient\StorePatientRequest;
use App\Http\Requests\Patient\UpdatePatientRequest;
use App\Http\Resources\PatientResource;
use App\Services\PatientService;
use App\Support\ApiResponse;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class PatientController extends Controller
{
    public function __construct(
        private readonly PatientService $patients,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            DomainCache::DOMAIN_PATIENTS,
            'patients.index',
            DomainCache::requestScope($request, ['q'], $request->user()),
            function () use ($request): array {
                $paginator = $this->patients->list(
                    $request->user(),
                    $request->only(['q']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => PatientResource::collection($paginator->items())->resolve($request),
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

    public function show(Request $request, string $patient): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            DomainCache::DOMAIN_PATIENTS,
            'patients.show',
            [
                'id' => $patient,
                'rbac' => DomainCache::userScope($request->user()),
            ],
            fn (): array => [
                'data' => (new PatientResource($this->patients->find($patient)))->resolve($request),
            ],
        );
    }

    public function store(StorePatientRequest $request): JsonResponse
    {
        $created = $this->patients->create($request->validated());

        return ApiResponse::created(new PatientResource($created), 'Paciente cadastrado com sucesso.');
    }

    public function update(UpdatePatientRequest $request, string $patient): JsonResponse
    {
        $updated = $this->patients->update($patient, $request->validated());

        return ApiResponse::success(new PatientResource($updated), 'Paciente atualizado com sucesso.');
    }

    public function destroy(string $patient): JsonResponse
    {
        $this->patients->delete($patient);

        return ApiResponse::success(null, 'Paciente excluído com sucesso.');
    }

    public function resetPortalPassword(string $patient): JsonResponse
    {
        $credentials = $this->patients->resetPortalPassword($patient);

        return ApiResponse::success($credentials, 'Nova senha do portal gerada com sucesso.');
    }
}
