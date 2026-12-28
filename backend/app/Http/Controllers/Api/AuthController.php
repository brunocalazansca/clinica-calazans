<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\CompleteRegistrationRequest;
use App\Http\Requests\Auth\ForgotPasswordRequest;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\RegisterRequest;
use App\Http\Requests\Auth\ResetPasswordRequest;
use App\Http\Requests\Auth\SetupPinRequest;
use App\Http\Requests\Auth\VerifyPinRequest;
use App\Http\Resources\UserResource;
use App\Services\AuthService;
use App\Services\UserOnboardingService;
use App\Support\ApiResponse;
use App\Support\CacheKeys;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Symfony\Component\HttpFoundation\RedirectResponse;

class AuthController extends Controller
{
    public function __construct(
        private readonly AuthService $authService,
        private readonly UserOnboardingService $onboardingService,
    ) {}

    public function register(RegisterRequest $request): JsonResponse
    {
        $result = $this->authService->register($request->validated());

        return ApiResponse::created([
            'user' => new UserResource($result['user']),
            'token' => $result['token'],
            'token_type' => 'Bearer',
        ], 'Cadastro realizado com sucesso.');
    }

    public function login(LoginRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $result = $this->authService->login($request->loginIdentifier(), $validated['password']);

        if (! empty($result['first_access_required'])) {
            return ApiResponse::success([
                'user' => new UserResource($result['user']),
                'first_access_required' => true,
                'activation_token' => $result['activation_token'],
            ], 'Finalize seu cadastro para iniciar o acesso.');
        }

        return ApiResponse::success([
            'user' => new UserResource($result['user']),
            'token' => $result['token'],
            'token_type' => 'Bearer',
        ], 'Autenticação realizada com sucesso.');
    }

    public function googleRedirect(): RedirectResponse
    {
        if (empty(config('services.google.client_id')) || empty(config('services.google.client_secret'))) {
            $frontend = rtrim((string) config('app.frontend_url', env('FRONTEND_URL', 'http://localhost:5173')), '/');
            $msg = urlencode('Login com Google ainda não configurado no servidor (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).');

            return redirect()->away("{$frontend}/login#oauth_error={$msg}");
        }

        return $this->authService->googleRedirect();
    }

    public function googleCallback(Request $request): JsonResponse|RedirectResponse
    {
        $frontend = rtrim((string) config('app.frontend_url', env('FRONTEND_URL', 'http://localhost:5173')), '/');

        try {
            $result = $this->authService->googleCallback();
        } catch (AuthorizationException $e) {
            if ($request->expectsJson()) {
                return ApiResponse::forbidden($e->getMessage());
            }
            $msg = urlencode($e->getMessage());

            return redirect()->away("{$frontend}/login#oauth_error={$msg}");
        } catch (\Throwable $e) {
            report($e);

            if ($request->expectsJson()) {
                return ApiResponse::error('Falha na autenticação com Google.', 422);
            }
            $msg = urlencode('Não foi possível concluir o login com Google. Tente novamente.');

            return redirect()->away("{$frontend}/login#oauth_error={$msg}");
        }

        if ($request->expectsJson()) {
            return ApiResponse::success([
                'user' => new UserResource($result['user']),
                'token' => $result['token'],
                'token_type' => 'Bearer',
                'needs_onboarding' => $result['needs_onboarding'],
            ], 'Autenticação via Google realizada com sucesso.');
        }

        $token = urlencode($result['token']);
        $extra = $result['needs_onboarding'] ? '&needs_onboarding=1' : '';

        return redirect()->away("{$frontend}/login#token={$token}{$extra}");
    }

    public function me(Request $request): JsonResponse
    {
        $user = $request->user();

        $payload = Cache::remember(
            CacheKeys::authUser($user->id),
            CacheKeys::TTL_AUTH_USER,
            fn (): array => (new UserResource($user->load(['roles.permissions', 'permissions'])))->resolve($request),
        );

        return ApiResponse::success($payload);
    }

    public function logout(Request $request): JsonResponse
    {
        $this->authService->logout($request->user());

        return ApiResponse::success(null, 'Sessão encerrada com sucesso.');
    }

    public function setupPin(SetupPinRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $user = $this->authService->setupPin(
            $request->user(),
            $validated['pin'],
            $validated['password'] ?? null,
        );

        return ApiResponse::success([
            'user' => new UserResource($user),
            'has_quick_pin' => true,
        ], 'PIN rápido configurado com sucesso.');
    }

    public function verifyPin(VerifyPinRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $this->authService->verifyPin($request->user(), $validated['pin']);

        return ApiResponse::success([
            'verified' => true,
            'verified_at' => now()->toIso8601String(),
        ], 'PIN validado com sucesso.');
    }

    public function forgotPassword(ForgotPasswordRequest $request): JsonResponse
    {
        $result = $this->authService->forgotPassword($request->validated()['email']);

        return ApiResponse::success(
            $result,
            'Se o e-mail estiver cadastrado, enviaremos as instruções de recuperação.',
        );
    }

    public function resetPassword(ResetPasswordRequest $request): JsonResponse
    {
        $validated = $request->validated();
        $this->authService->resetPassword(
            $validated['email'],
            $validated['token'],
            $validated['password'],
        );

        return ApiResponse::success(null, 'Senha redefinida com sucesso.');
    }

    public function completeRegistration(CompleteRegistrationRequest $request): JsonResponse
    {
        $hasToken = $request->filled('token');
        $authUser = $hasToken ? null : $request->user('sanctum');

        if ($authUser !== null) {
            $updated = $this->onboardingService->completeForAuthenticatedUser(
                $authUser,
                $request->validated(),
            );

            return ApiResponse::success([
                'user' => new UserResource($updated),
            ], 'Cadastro finalizado com sucesso.');
        }

        $result = $this->onboardingService->completeViaActivationLink($request->validated());

        return ApiResponse::success([
            'user' => new UserResource($result['user']),
            'token' => $result['token'],
            'token_type' => 'Bearer',
        ], 'Cadastro ativado com sucesso.');
    }
}
