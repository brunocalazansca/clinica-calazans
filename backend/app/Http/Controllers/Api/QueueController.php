<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Queue\StoreQueueEntryRequest;
use App\Http\Requests\Queue\UpdateQueueStatusRequest;
use App\Http\Resources\QueueEntryResource;
use App\Services\QueueService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class QueueController extends Controller
{
    public function __construct(
        private readonly QueueService $queue,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->queue->list(
            $request->only(['date', 'all_dates', 'status', 'doctor_id', 'service_type', 'priority', 'q']),
            (int) $request->integer('per_page', 50),
        );

        return ApiResponse::success(
            QueueEntryResource::collection($paginator->items()),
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

    public function store(StoreQueueEntryRequest $request): JsonResponse
    {
        $entry = $this->queue->enqueue($request->validated(), $request->user());

        return ApiResponse::created(new QueueEntryResource($entry), 'Paciente adicionado à fila.');
    }

    public function updateStatus(UpdateQueueStatusRequest $request, string $entry): JsonResponse
    {
        $updated = $this->queue->updateStatus($entry, $request->validated());

        return ApiResponse::success(new QueueEntryResource($updated), 'Status da fila atualizado.');
    }

    public function callNext(Request $request): JsonResponse
    {
        $called = $this->queue->callNext(
            $request->filled('doctor_id') ? (string) $request->input('doctor_id') : null,
            $request->filled('date') ? (string) $request->input('date') : null,
        );

        return ApiResponse::success(new QueueEntryResource($called), 'Próximo paciente chamado.');
    }
}
