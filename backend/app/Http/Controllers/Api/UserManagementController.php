<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\User\AssignUserRoleRequest;
use App\Http\Requests\User\UpdateUserStatusRequest;
use App\Http\Resources\UserResource;
use App\Models\User;
use App\Services\UserManagementService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class UserManagementController extends Controller
{
    public function __construct(
        private readonly UserManagementService $users,
    ) {}

    public function index(Request $request): JsonResponse
    {
        $paginator = $this->users->list(
            $request->only(['q', 'role', 'status']),
            (int) $request->integer('per_page', 25),
        );

        $items = collect($paginator->items())->map(function (User $user): array {
            $active = $user->isActive();
            $needsOnboarding = $user->needsOnboarding();
            $statusLabel = ! $active
                ? 'Desativado'
                : ($needsOnboarding ? 'Pendente de ativação' : 'Ativo');

            $linkedType = null;
            $linkedId = null;
            if ($user->employee) {
                $linkedType = 'employee';
                $linkedId = $user->employee->id;
            } elseif ($user->doctor) {
                $linkedType = 'doctor';
                $linkedId = $user->doctor->id;
            } elseif ($user->patient) {
                $linkedType = 'patient';
                $linkedId = $user->patient->id;
            }

            return [
                'id' => (string) $user->id,
                'user_id' => (string) $user->id,
                'name' => $user->name,
                'full_name' => $user->name,
                'email' => $user->email,
                'role' => $user->primaryRole(),
                'roles' => $user->getRoleNames()->values()->all(),
                'active' => $active,
                'onboarding_completed_at' => $user->onboarding_completed_at?->toIso8601String(),
                'needs_onboarding' => $needsOnboarding,
                'status' => $statusLabel,
                'linked_type' => $linkedType,
                'linked_id' => $linkedId,
                'created_at' => $user->created_at?->toIso8601String(),
            ];
        })->all();

        return ApiResponse::success(
            $items,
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

    public function storeRole(AssignUserRoleRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $userId = (int) ($validated['user_id'] ?? 0);

        if ($userId <= 0) {
            return ApiResponse::validationError(['user_id' => ['Selecione um usuário válido.']]);
        }

        $updated = $this->users->assignRole($userId, (string) $validated['role']);

        return ApiResponse::success(
            new UserResource($updated),
            'Perfil de permissão atualizado com sucesso.',
        );
    }

    public function updateRole(AssignUserRoleRequest $request, int $user): JsonResponse
    {
        $updated = $this->users->assignRole($user, (string) $request->validated('role'));

        return ApiResponse::success(
            new UserResource($updated),
            'Perfil de permissão atualizado com sucesso.',
        );
    }

    public function updateStatus(UpdateUserStatusRequest $request, int $user): JsonResponse
    {
        $active = (bool) $request->validated('active');
        $updated = $this->users->updateStatus($user, $active);

        return ApiResponse::success(
            new UserResource($updated),
            $active ? 'Acesso do usuário reativado com sucesso.' : 'Acesso do usuário desativado com sucesso.',
        );
    }

    public function resendActivation(int $user): JsonResponse
    {
        $result = $this->users->resendActivation($user);

        return ApiResponse::success(
            $result,
            'Novo link de ativação gerado com validade de 48 horas.',
        );
    }

    public function destroyRole(int $user): JsonResponse
    {
        $updated = $this->users->assignRole($user, 'paciente');

        return ApiResponse::success(
            new UserResource($updated),
            'Acesso administrativo removido; usuário definido como Paciente.',
        );
    }
}
