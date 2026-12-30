<?php

namespace App\Http\Middleware;

use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class SecurityHeaders
{
    /**
     * Sensitive or authenticated API path patterns whose HTTP responses must never be cached
     * by browsers, shared proxies, or CDNs (preserving internal server-side DomainCache).
     *
     * @var list<string>
     */
    private const NO_STORE_PATTERNS = [
        'api/auth/*',
        'api/user',
        'api/dashboard*',
        'api/patients*',
        'api/employees*',
        'api/schedules/appointments*',
        'api/exams*',
        'api/finance*',
        'api/time-tracking*',
        'api/days-off*',
        'api/salary-advances*',
        'api/users*',
        'api/security*',
        'api/queue*',
        'api/visits*',
        'api/clinical-documents*',
        'api/medications*',
        'api/reviews*',
        'api/corrections*',
    ];

    public function handle(Request $request, Closure $next): Response
    {
        if (function_exists('header_remove')) {
            @header_remove('X-Powered-By');
        }

        /** @var Response $response */
        $response = $next($request);

        $response->headers->remove('X-Powered-By');

        $response->headers->set('X-Content-Type-Options', 'nosniff');
        $response->headers->set('X-Frame-Options', 'DENY');
        $response->headers->set('Referrer-Policy', 'strict-origin-when-cross-origin');
        $response->headers->set('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');

        $forwardedProto = strtolower(trim(explode(',', (string) $request->header('X-Forwarded-Proto', ''))[0] ?? ''));
        $isHttps = $request->isSecure() || $forwardedProto === 'https';

        if ((app()->isProduction() || (bool) config('app.force_https', false)) && $isHttps) {
            $response->headers->set(
                'Strict-Transport-Security',
                'max-age=31536000; includeSubDomains; preload',
            );
        }

        if ($this->shouldDisableClientCache($request)) {
            $response->headers->set('Cache-Control', 'no-store, private');
            $response->headers->set('Pragma', 'no-cache');
        }

        return $response;
    }

    private function shouldDisableClientCache(Request $request): bool
    {
        if ($request->user() !== null || $request->hasHeader('Authorization')) {
            return true;
        }

        return $request->is(...self::NO_STORE_PATTERNS);
    }
}
