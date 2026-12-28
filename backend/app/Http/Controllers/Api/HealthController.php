<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\DefaultAdminService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;

class HealthController extends Controller
{
    public function __invoke(DefaultAdminService $defaultAdmin): JsonResponse
    {
        $defaultAdmin->ensureIfMissing();

        return ApiResponse::success([
            'service' => config('app.name'),
            'status' => 'operational',
            'timestamp' => now()->toIso8601String(),
        ], 'API operacional.');
    }
}
