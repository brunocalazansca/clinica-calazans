<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Medication\StoreMedicationMovementRequest;
use App\Http\Requests\Medication\StoreMedicationRequest;
use App\Http\Requests\Medication\UpdateMedicationRequest;
use App\Http\Resources\MedicationMovementResource;
use App\Http\Resources\MedicationResource;
use App\Services\MedicationService;
use App\Support\ApiResponse;
use App\Support\CacheKeys;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class MedicationController extends Controller
{
    public function __construct(
        private readonly MedicationService $medications,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            DomainCache::DOMAIN_MEDICATIONS,
            'medications.index',
            DomainCache::requestScope($request, ['q', 'stock_status', 'active', 'include_inactive', 'is_internal_use']),
            function () use ($request): array {
                $paginator = $this->medications->list(
                    $request->only(['q', 'stock_status', 'active', 'include_inactive', 'is_internal_use']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => MedicationResource::collection($paginator->items())->resolve($request),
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

    public function store(StoreMedicationRequest $request): JsonResponse
    {
        $created = $this->medications->create($request->validated());

        return ApiResponse::created(new MedicationResource($created), 'Medicamento cadastrado com sucesso.');
    }

    public function update(UpdateMedicationRequest $request, string $medication): JsonResponse
    {
        $updated = $this->medications->update($medication, $request->validated());

        return ApiResponse::success(new MedicationResource($updated), 'Medicamento atualizado com sucesso.');
    }

    public function destroy(string $medication): JsonResponse
    {
        $result = $this->medications->delete($medication);
        $message = $result['deactivated']
            ? 'Medicamento desativado para preservar o histórico de movimentações.'
            : 'Medicamento excluído com sucesso.';

        return ApiResponse::success($result, $message);
    }

    public function summary(Request $request): JsonResponse
    {
        $rawInternal = $request->query('is_internal_use');
        $isInternalUse = null;
        if ($rawInternal !== null && $rawInternal !== '') {
            $isInternalUse = filter_var($rawInternal, FILTER_VALIDATE_BOOLEAN, FILTER_NULL_ON_FAILURE);
        }

        return $this->cache->rememberApiResponse(
            DomainCache::DOMAIN_MEDICATIONS,
            'medications.summary',
            [
                'day' => now(config('app.timezone'))->toDateString(),
                'is_internal_use' => $isInternalUse === null ? 'all' : ($isInternalUse ? 'true' : 'false'),
            ],
            fn (): array => [
                'data' => $this->medications->summary($isInternalUse),
            ],
            'OK',
            CacheKeys::TTL_MEDICATIONS_SUMMARY,
        );
    }

    public function movements(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_MEDICATIONS, DomainCache::DOMAIN_PATIENTS],
            'medications.movements',
            DomainCache::requestScope($request, ['medication_id', 'type', 'is_internal_use', 'start_date', 'end_date', 'date_from', 'date_to', 'patient_id', 'q']),
            function () use ($request): array {
                $paginator = $this->medications->listMovements(
                    $request->only(['medication_id', 'type', 'is_internal_use', 'start_date', 'end_date', 'date_from', 'date_to', 'patient_id', 'q']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => MedicationMovementResource::collection($paginator->items())->resolve($request),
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

    public function storeMovement(StoreMedicationMovementRequest $request): JsonResponse
    {
        $movement = $this->medications->registerMovement($request->user(), $request->validated());

        $message = $movement->type === 'entrada'
            ? 'Entrada de medicamento registrada com sucesso.'
            : 'Saída de medicamento registrada com sucesso.';

        return ApiResponse::created(new MedicationMovementResource($movement), $message);
    }
}
