<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\SecurityAuditLog;
use App\Services\SecurityAuditService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class SecurityAuditController extends Controller
{
    public function __construct(
        private readonly SecurityAuditService $securityAudit,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->securityAudit->paginate(
            $request->only(['event_type', 'severity', 'user_id', 'ip_address', 'from', 'to']),
            (int) $request->integer('per_page', 25),
        );

        $items = collect($paginator->items())->map(static fn (SecurityAuditLog $log): array => [
            'id' => $log->id,
            'event_type' => $log->event_type,
            'severity' => $log->severity,
            'user_id' => $log->user_id,
            'user_name' => $log->user?->name,
            'ip_address' => $log->ip_address,
            'user_agent' => $log->user_agent,
            'route' => $log->route,
            'metadata' => $log->metadata ?? [],
            'created_at' => $log->created_at?->toIso8601String(),
        ])->values()->all();

        return ApiResponse::success(
            data: $items,
            meta: [
                'current_page' => $paginator->currentPage(),
                'per_page' => $paginator->perPage(),
                'total' => $paginator->total(),
                'last_page' => $paginator->lastPage(),
            ],
        );
    }
}
