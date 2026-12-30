<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Http\Requests\Auth\ForgotPasswordRequest;
use App\Http\Requests\Auth\LoginRequest;
use App\Http\Requests\Auth\RegisterRequest;
use App\Http\Requests\Auth\ResetPasswordRequest;
use App\Http\Requests\Auth\SetupPinRequest;
use App\Http\Requests\Auth\VerifyPinRequest;
use App\Http\Resources\UserResource;
use App\Services\AuthService;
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

        return ApiResponse::success([
            'user' => new UserResource($result['user']),
            'token' => $result['token'],
            'token_type' => 'Bearer',
        ], 'Autenticação realizada com sucesso.');
    }

    public function googleRedirect(): RedirectResponse
    {
        if (empty(config('services.google.client_id')) || empty(config('services.google.client_secret'))) {
            $frontend = $this->trustedFrontendOrigin();
            $msg = urlencode('Login com Google ainda não configurado no servidor (GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET).');

            return redirect()->away("{$frontend}/entrar#oauth_error={$msg}");
        }

        return $this->authService->googleRedirect();
    }

    public function googleCallback(Request $request): JsonResponse|RedirectResponse
    {
        $frontend = $this->trustedFrontendOrigin();
        $clearStateCookie = cookie()->forget(AuthService::OAUTH_STATE_COOKIE, '/api/auth/google');

        try {
            $result = $this->authService->googleCallback($request);
        } catch (AuthorizationException $e) {
            if ($request->expectsJson()) {
                return ApiResponse::forbidden($e->getMessage())->withCookie($clearStateCookie);
            }
            $msg = urlencode($e->getMessage());

            return redirect()->away("{$frontend}/entrar#oauth_error={$msg}")->withCookie($clearStateCookie);
        } catch (\Throwable $e) {
            report($e);

            if ($request->expectsJson()) {
                return ApiResponse::error('Falha na autenticação com Google.', 422)->withCookie($clearStateCookie);
            }
            $msg = urlencode('Não foi possível concluir o login com Google. Tente novamente.');

            return redirect()->away("{$frontend}/entrar#oauth_error={$msg}")->withCookie($clearStateCookie);
        }

        if ($request->expectsJson()) {
            return ApiResponse::success([
                'user' => new UserResource($result['user']),
                'token' => $result['token'],
                'token_type' => 'Bearer',
                'needs_onboarding' => false,
            ], 'Autenticação via Google realizada com sucesso.')->withCookie($clearStateCookie);
        }

        $token = urlencode($result['token']);

        return redirect()->away("{$frontend}/entrar#token={$token}")->withCookie($clearStateCookie);
    }

    /**
     * Resolves and sanitizes the trusted FRONTEND_URL origin from server configuration only,
     * rejecting untrusted schemes, userinfo, or client-supplied redirect parameters (anti-Open Redirect).
     */
    private function trustedFrontendOrigin(): string
    {
        $configured = trim((string) config('app.frontend_url', 'http://localhost:5173'));
        $parts = parse_url($configured);

        $allowedSchemes = app()->isProduction() ? ['https'] : ['http', 'https'];
        $scheme = isset($parts['scheme']) ? strtolower($parts['scheme']) : '';
        $host = isset($parts['host']) ? strtolower($parts['host']) : '';
        $port = isset($parts['port']) ? (int) $parts['port'] : null;

        if (! in_array($scheme, $allowedSchemes, true) || $host === '' || isset($parts['user']) || isset($parts['pass'])) {
            return app()->isProduction() ? 'https://localhost' : 'http://localhost:5173';
        }

        return "{$scheme}://{$host}".($port !== null ? ":{$port}" : '');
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
}
