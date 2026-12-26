<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Employee\StoreEmployeeRequest;
use App\Http\Requests\Employee\UpdateEmployeeRequest;
use App\Http\Resources\EmployeeResource;
use App\Services\EmployeeService;
use App\Support\ApiResponse;
use App\Support\DomainCache;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class EmployeeController extends Controller
{
    public function __construct(
        private readonly EmployeeService $employees,
        private readonly DomainCache $cache,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            DomainCache::DOMAIN_EMPLOYEES,
            'employees.index',
            DomainCache::requestScope($request, ['q', 'active', 'department'], $request->user()),
            function () use ($request): array {
                $paginator = $this->employees->list(
                    $request->user(),
                    $request->only(['q', 'active', 'department']),
                    (int) $request->integer('per_page', 25),
                );

                return [
                    'data' => EmployeeResource::collection($paginator->items())->resolve($request),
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

    public function show(Request $request, string $employee): JsonResponse
    {
        return $this->cache->rememberApiResponse(
            DomainCache::DOMAIN_EMPLOYEES,
            'employees.show',
            ['id' => $employee],
            fn (): array => [
                'data' => (new EmployeeResource($this->employees->find($employee)))->resolve($request),
            ],
        );
    }

    public function store(StoreEmployeeRequest $request): JsonResponse
    {
        $created = $this->employees->create($request->validated());

        return ApiResponse::created(new EmployeeResource($created), 'Funcionário cadastrado com sucesso.');
    }

    public function update(UpdateEmployeeRequest $request, string $employee): JsonResponse
    {
        $updated = $this->employees->update($employee, $request->validated());

        return ApiResponse::success(new EmployeeResource($updated), 'Funcionário atualizado com sucesso.');
    }

    public function destroy(string $employee): JsonResponse
    {
        $this->employees->delete($employee);

        return ApiResponse::success(null, 'Funcionário excluído com sucesso.');
    }
}
