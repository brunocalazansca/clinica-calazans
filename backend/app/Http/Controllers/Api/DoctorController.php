<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Schedule\StoreDoctorRequest;
use App\Http\Requests\Schedule\UpdateDoctorRequest;
use App\Http\Resources\DoctorResource;
use App\Services\DoctorService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class DoctorController extends Controller
{
    public function __construct(
        private readonly DoctorService $doctors,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->doctors->list(
            $request->user(),
            $request->only(['q', 'active']),
            (int) $request->integer('per_page', 25),
        );

        return ApiResponse::success(
            DoctorResource::collection($paginator->items()),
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

    public function show(string $doctor): JsonResponse
    {
        return ApiResponse::success(new DoctorResource($this->doctors->find($doctor)));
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
