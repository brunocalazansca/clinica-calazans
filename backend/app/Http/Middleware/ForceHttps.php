<?php

namespace App\Http\Middleware;

use App\Support\ApiResponse;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class ForceHttps
{
    /**
     * Internal container healthcheck paths allowed over plain HTTP inside Railway/Render/Docker networks.
     *
     * @var list<string>
     */
    private const EXEMPT_PATHS = [
        'up',
        'api/health',
    ];

    public function handle(Request $request, Closure $next): Response
    {
        if (! app()->isProduction() && ! (bool) config('app.force_https', false)) {
            return $next($request);
        }

        if ($request->is(...self::EXEMPT_PATHS)) {
            return $next($request);
        }

        $forwardedProto = strtolower(trim(explode(',', (string) $request->header('X-Forwarded-Proto', ''))[0] ?? ''));
        $isSecure = $request->isSecure() || $forwardedProto === 'https';

        if ($isSecure) {
            return $next($request);
        }

        if ($request->is('api/*') || $request->expectsJson()) {
            return ApiResponse::error(
                message: 'Conexão HTTPS obrigatória em ambiente de produção.',
                status: 403,
                code: 'HTTPS_REQUIRED',
            );
        }

        if (in_array($request->method(), ['GET', 'HEAD'], true)) {
            return redirect()->secure($request->getRequestUri(), 301);
        }

        return ApiResponse::error(
            message: 'Conexão HTTPS obrigatória em ambiente de produção.',
            status: 403,
            code: 'HTTPS_REQUIRED',
        );
    }
}
