<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Queue\CallNextQueueRequest;
use App\Http\Requests\Queue\UpdateQueueStatusRequest;
use App\Http\Resources\QueueEntryResource;
use App\Services\QueueService;
use App\Support\ApiResponse;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class QueueController extends Controller
{
    public function __construct(
        private readonly QueueService $queue,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            [DomainCache::DOMAIN_QUEUE, DomainCache::DOMAIN_PATIENTS, DomainCache::DOMAIN_DOCTORS, DomainCache::DOMAIN_EXAMS],
            'queue.index',
            array_merge(
                DomainCache::requestScope(
                    $request,
                    ['date', 'all_dates', 'status', 'doctor_id', 'service_type', 'priority', 'q'],
                    $request->user(),
                ),
                ['default_date' => now(config('app.timezone'))->toDateString()],
            ),
            function () use ($request): array {
                $paginator = $this->queue->list(
                    $request->user(),
                    $request->only(['date', 'all_dates', 'status', 'doctor_id', 'service_type', 'priority', 'q']),
                    (int) $request->integer('per_page', 50),
                );

                return [
                    'data' => QueueEntryResource::collection($paginator->items())->resolve($request),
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

    public function updateStatus(UpdateQueueStatusRequest $request, string $entry): JsonResponse
    {
        $updated = $this->queue->updateStatus(
            $entry,
            $request->safe()->except(['file']),
            $request->user(),
            $request->file('file'),
        );

        return ApiResponse::success(new QueueEntryResource($updated), 'Status da fila atualizado.');
    }

    public function callNext(CallNextQueueRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $called = $this->queue->callNext(
            $request->user(),
            isset($validated['doctor_id']) ? (string) $validated['doctor_id'] : null,
            isset($validated['date']) ? (string) $validated['date'] : null,
        );

        return ApiResponse::success(new QueueEntryResource($called), 'Próximo paciente chamado.');
    }

    public function destroy(string $entry): JsonResponse
    {
        $result = $this->queue->remove($entry);

        return ApiResponse::success($result, 'Paciente removido da fila de atendimento.');
    }
}
