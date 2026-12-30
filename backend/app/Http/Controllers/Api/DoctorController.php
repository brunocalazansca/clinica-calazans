<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Schedule\StoreDoctorRequest;
use App\Http\Requests\Schedule\UpdateDoctorRequest;
use App\Http\Resources\DoctorResource;
use App\Services\DoctorService;
use App\Support\ApiResponse;
use App\Support\CacheKeys;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DoctorController extends Controller
{
    public function __construct(
        private readonly DoctorService $doctors,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            DomainCache::DOMAIN_DOCTORS,
            'doctors.index',
            DomainCache::requestScope($request, ['q', 'active'], $request->user()),
            function () use ($request): array {
                $paginator = $this->doctors->list(
                    $request->user(),
                    $request->only(['q', 'active']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => DoctorResource::collection($paginator->items())->resolve($request),
                    'meta' => [
                        'current_page' => $paginator->currentPage(),
                        'per_page' => $paginator->perPage(),
                        'total' => $paginator->total(),
                        'last_page' => $paginator->lastPage(),
                    ],
                ];
            },
            'OK',
            CacheKeys::TTL_DOCTORS,
        );
    }

    public function show(Request $request, string $doctor): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            DomainCache::DOMAIN_DOCTORS,
            'doctors.show',
            [
                'id' => $doctor,
                'rbac' => DomainCache::userScope($request->user()),
            ],
            fn (): array => [
                'data' => (new DoctorResource($this->doctors->find($doctor)))->resolve($request),
            ],
        );
    }

    public function store(StoreDoctorRequest $request): JsonResponse
    {
        $created = $this->doctors->create($request->validated());

        return ApiResponse::created(new DoctorResource($created), 'Médico cadastrado com sucesso.');
    }

    public function update(UpdateDoctorRequest $request, string $doctor): JsonResponse
    {
        $updated = $this->doctors->update($doctor, $request->validated());

        return ApiResponse::success(new DoctorResource($updated), 'Médico atualizado com sucesso.');
    }

    public function destroy(string $doctor): JsonResponse
    {
        $this->doctors->delete($doctor);

        return ApiResponse::success(null, 'Médico excluído com sucesso.');
    }
}
