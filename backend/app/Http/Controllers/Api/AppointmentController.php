<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Schedule\StoreAppointmentRequest;
use App\Http\Requests\Schedule\UpdateAppointmentRequest;
use App\Http\Resources\AppointmentResource;
use App\Services\AppointmentService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AppointmentController extends Controller
{
    public function __construct(
        private readonly AppointmentService $appointments,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->appointments->list(
            $request->user(),
            $request->only(['q', 'date', 'status', 'doctor_id', 'patient_id']),
            (int) $request->integer('per_page', 25),
        );

        return ApiResponse::success(
            AppointmentResource::collection($paginator->items()),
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

    public function availableSlots(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'doctor_id' => ['required', 'uuid', 'exists:doctors,id'],
            'date' => ['required', 'date'],
        ]);

        return ApiResponse::success(
            $this->appointments->availableSlots($validated['doctor_id'], $validated['date']),
        );
    }

    public function show(string $appointment): JsonResponse
    {
        return ApiResponse::success(new AppointmentResource($this->appointments->find($appointment)));
    }

    public function store(StoreAppointmentRequest $request): JsonResponse
    {
        $created = $this->appointments->create($request->user(), $request->validated());

        return ApiResponse::created(new AppointmentResource($created), 'Agendamento registrado com sucesso.');
    }

    public function update(UpdateAppointmentRequest $request, string $appointment): JsonResponse
    {
        $updated = $this->appointments->update($request->user(), $appointment, $request->validated());

        return ApiResponse::success(new AppointmentResource($updated), 'Agendamento atualizado com sucesso.');
    }

    public function destroy(string $appointment): JsonResponse
    {
        $this->appointments->delete($appointment);

        return ApiResponse::success(null, 'Agendamento excluído com sucesso.');
    }
}
