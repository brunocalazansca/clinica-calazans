<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Schedule\StoreDoctorScheduleRequest;
use App\Http\Requests\Schedule\UpdateDoctorScheduleRequest;
use App\Http\Resources\DoctorScheduleResource;
use App\Services\DoctorScheduleService;
use App\Support\ApiResponse;
use App\Support\CacheKeys;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DoctorScheduleController extends Controller
{
    public function __construct(
        private readonly DoctorScheduleService $schedules,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_SCHEDULES, DomainCache::DOMAIN_DOCTORS],
            'schedules.index',
            DomainCache::requestScope($request, ['doctor_id', 'active', 'has_ultrasound', 'specific_date'], $request->user()),
            function () use ($request): array {
                $paginator = $this->schedules->list(
                    $request->user(),
                    $request->only(['doctor_id', 'active', 'has_ultrasound', 'specific_date']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => DoctorScheduleResource::collection($paginator->items())->resolve($request),
                    'meta' => [
                        'current_page' => $paginator->currentPage(),
                        'per_page' => $paginator->perPage(),
                        'total' => $paginator->total(),
                        'last_page' => $paginator->lastPage(),
                    ],
                ];
            },
            'OK',
            CacheKeys::TTL_DOCTOR_SCHEDULES,
        );
    }

    public function show(Request $request, string $schedule): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_SCHEDULES, DomainCache::DOMAIN_DOCTORS],
            'schedules.show',
            ['id' => $schedule],
            fn (): array => [
                'data' => (new DoctorScheduleResource($this->schedules->find($schedule)))->resolve($request),
            ],
        );
    }

    public function store(StoreDoctorScheduleRequest $request): JsonResponse
    {
        $created = $this->schedules->create($request->validated());

        return ApiResponse::created(new DoctorScheduleResource($created), 'Horário médico cadastrado com sucesso.');
    }

    public function update(UpdateDoctorScheduleRequest $request, string $schedule): JsonResponse
    {
        $updated = $this->schedules->update($schedule, $request->validated());

        return ApiResponse::success(new DoctorScheduleResource($updated), 'Horário médico atualizado com sucesso.');
    }

    public function destroy(string $schedule): JsonResponse
    {
        $this->schedules->delete($schedule);

        return ApiResponse::success(null, 'Horário médico excluído com sucesso.');
    }
}
