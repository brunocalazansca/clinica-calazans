<?php

use App\Http\Middleware\EnsureUserIsActive;
use App\Http\Middleware\ForceHttps;
use App\Http\Middleware\SanitizeInput;
use App\Http\Middleware\SecurityHeaders;
use App\Models\SecurityAuditLog;
use App\Services\SecurityAuditService;
use App\Support\ApiResponse;
use Illuminate\Auth\Access\AuthorizationException;
use Illuminate\Auth\AuthenticationException;
use Illuminate\Database\Eloquent\ModelNotFoundException;
use Illuminate\Database\QueryException;
use Illuminate\Foundation\Application;
use Illuminate\Foundation\Configuration\Exceptions;
use Illuminate\Foundation\Configuration\Middleware;
use Illuminate\Http\Request;
use Illuminate\Validation\ValidationException;
use Spatie\Permission\Exceptions\UnauthorizedException as SpatieUnauthorizedException;
use Spatie\Permission\Middleware\PermissionMiddleware;
use Spatie\Permission\Middleware\RoleMiddleware;
use Spatie\Permission\Middleware\RoleOrPermissionMiddleware;
use Symfony\Component\HttpKernel\Exception\AccessDeniedHttpException;
use Symfony\Component\HttpKernel\Exception\HttpExceptionInterface;
use Symfony\Component\HttpKernel\Exception\NotFoundHttpException;
use Symfony\Component\HttpKernel\Exception\TooManyRequestsHttpException;

return Application::configure(basePath: dirname(__DIR__))
    ->withRouting(
        web: __DIR__.'/../routes/web.php',
        api: __DIR__.'/../routes/api.php',
        commands: __DIR__.'/../routes/console.php',
        health: '/up',
    )
    ->withMiddleware(function (Middleware $middleware): void {
        $middleware->trustProxies(
            at: '*',
            headers: Request::HEADER_X_FORWARDED_FOR
                | Request::HEADER_X_FORWARDED_HOST
                | Request::HEADER_X_FORWARDED_PORT
                | Request::HEADER_X_FORWARDED_PROTO
                | Request::HEADER_X_FORWARDED_AWS_ELB,
        );

        $middleware->prepend(SecurityHeaders::class);
        $middleware->append(ForceHttps::class);
        $middleware->append(SanitizeInput::class);

        $middleware->redirectGuestsTo(
            fn (Request $request): ?string => $request->is('api/*') || $request->expectsJson()
                ? null
                : '/entrar',
        );

        $middleware->alias([
            'active' => EnsureUserIsActive::class,
            'role' => RoleMiddleware::class,
            'permission' => PermissionMiddleware::class,
            'role_or_permission' => RoleOrPermissionMiddleware::class,
        ]);
    })
    ->withExceptions(function (Exceptions $exceptions): void {
        $isApiRequest = static fn (Request $request): bool => $request->is('api/*') || $request->expectsJson();

        $exceptions->shouldRenderJsonWhen($isApiRequest);

        $exceptions->render(function (ValidationException $e, Request $request) use ($isApiRequest) {
            if (! $isApiRequest($request)) {
                return null;
            }

            return ApiResponse::validationError($e->errors(), $e->getMessage());
        });

        $exceptions->render(function (AuthenticationException $e, Request $request) use ($isApiRequest) {
            if (! $isApiRequest($request)) {
                return null;
            }

            return ApiResponse::unauthorized();
        });

        $exceptions->render(function (AuthorizationException|AccessDeniedHttpException|SpatieUnauthorizedException $e, Request $request) use ($isApiRequest) {
            if (! $isApiRequest($request)) {
                return null;
            }

            if (! $request->is('api/auth/login') && ! $request->is('api/auth/google/callback')) {
                $eventType = $e instanceof SpatieUnauthorizedException
                    ? SecurityAuditService::EVENT_ACCESS_FORBIDDEN
                    : SecurityAuditService::EVENT_IDOR_BLOCKED;

                app(SecurityAuditService::class)->record(
                    eventType: $eventType,
                    severity: SecurityAuditLog::SEVERITY_WARNING,
                    metadata: [
                        'exception' => class_basename($e->getPrevious() ?? $e),
                        'reason' => $e->getMessage() !== '' ? $e->getMessage() : 'forbidden',
                    ],
                    request: $request,
                );
            }

            return ApiResponse::forbidden(
                $e->getMessage() !== '' ? $e->getMessage() : 'Você não tem permissão para executar esta ação.',
            );
        });

        $exceptions->render(function (ModelNotFoundException|NotFoundHttpException $e, Request $request) use ($isApiRequest) {
            if (! $isApiRequest($request)) {
                return null;
            }

            return ApiResponse::notFound();
        });

        $exceptions->render(function (TooManyRequestsHttpException $e, Request $request) use ($isApiRequest) {
            if (! $isApiRequest($request)) {
                return null;
            }

            app(SecurityAuditService::class)->record(
                eventType: SecurityAuditService::EVENT_RATE_LIMITED,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: [
                    'retry_after' => $e->getHeaders()['Retry-After'] ?? null,
                ],
                request: $request,
            );

            return ApiResponse::error(
                message: 'Muitas tentativas em sequência. Aguarde alguns instantes e tente novamente.',
                status: 429,
                code: 'TOO_MANY_REQUESTS',
            )->withHeaders($e->getHeaders());
        });

        $exceptions->render(function (HttpExceptionInterface $e, Request $request) use ($isApiRequest) {
            if (! $isApiRequest($request)) {
                return null;
            }

            $status = $e->getStatusCode();
            if ($status >= 500 && ! config('app.debug')) {
                return ApiResponse::error(
                    message: 'Ocorreu um erro interno no servidor. Tente novamente em instantes.',
                    status: $status,
                    code: 'INTERNAL_SERVER_ERROR',
                );
            }

            return ApiResponse::error(
                message: $e->getMessage() !== '' ? $e->getMessage() : 'Erro ao processar a requisição.',
                status: $status,
            );
        });

        $exceptions->render(function (QueryException|\PDOException $e, Request $request) use ($isApiRequest) {
            if (! $isApiRequest($request)) {
                return null;
            }

            return ApiResponse::error(
                message: 'Ocorreu um erro interno ao processar os dados. Tente novamente em instantes.',
                status: 500,
                code: 'INTERNAL_SERVER_ERROR',
            );
        });

        $exceptions->render(function (\Throwable $e, Request $request) use ($isApiRequest) {
            if (! $isApiRequest($request)) {
                return null;
            }

            if (config('app.debug')) {
                return ApiResponse::error(
                    message: $e->getMessage() !== '' ? $e->getMessage() : 'Erro interno em modo de depuração.',
                    status: 500,
                    code: 'INTERNAL_SERVER_ERROR',
                );
            }

            return ApiResponse::error(
                message: 'Ocorreu um erro interno no servidor. Tente novamente em instantes.',
                status: 500,
                code: 'INTERNAL_SERVER_ERROR',
            );
        });
    })->create();
