<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ClinicDashboardService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ClinicDashboardController extends Controller
{
    public function __construct(
        private readonly ClinicDashboardService $dashboardService,
    ) {}

    public function metrics(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'day' => ['nullable', 'date'],
        ]);

        $metrics = $this->dashboardService->metrics(
            $request->user(),
            $validated['day'] ?? null,
        );

        return ApiResponse::success($metrics);
    }
}
