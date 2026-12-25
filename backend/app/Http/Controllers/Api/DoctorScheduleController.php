<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Schedule\StoreDoctorScheduleRequest;
use App\Http\Requests\Schedule\UpdateDoctorScheduleRequest;
use App\Http\Resources\DoctorScheduleResource;
use App\Services\DoctorScheduleService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DoctorScheduleController extends Controller
{
    public function __construct(
        private readonly DoctorScheduleService $schedules,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->schedules->list(
            $request->user(),
            $request->only(['doctor_id', 'active', 'has_ultrasound', 'specific_date']),
            (int) $request->integer('per_page', 25),
        );

        return ApiResponse::success(
            DoctorScheduleResource::collection($paginator->items()),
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

    public function show(string $schedule): JsonResponse
    {
        return ApiResponse::success(new DoctorScheduleResource($this->schedules->find($schedule)));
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
