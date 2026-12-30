<?php

namespace App\Http\Middleware;

use App\Models\SecurityAuditLog;
use App\Models\User;
use App\Services\SecurityAuditService;
use App\Support\ApiResponse;
use App\Support\CacheKeys;
use Closure;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\Response;

class EnsureUserIsActive
{
    public function __construct(
        private readonly SecurityAuditService $securityAudit,
    ) {}

    /**
     * Blocks deactivated accounts immediately even if a previously issued Bearer token
     * or cached session is presented, revoking the token and logging the attempt.
     */
    public function handle(Request $request, Closure $next): Response
    {
        $user = $request->user();

        if ($user instanceof User && ! $user->isActive()) {
            $user->currentAccessToken()?->delete();
            CacheKeys::forgetAuthUser($user->id);

            $this->securityAudit->record(
                eventType: SecurityAuditService::EVENT_LOGIN_BLOCKED_INACTIVE,
                severity: SecurityAuditLog::SEVERITY_WARNING,
                metadata: ['source' => 'active_middleware'],
                actor: $user,
                request: $request,
            );

            return ApiResponse::forbidden('Sua conta está desativada. Entre em contato com a administração.');
        }

        return $next($request);
    }
}
