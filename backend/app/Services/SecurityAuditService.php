<?php

namespace App\Services;

use App\Logging\SensitiveDataSanitizerProcessor;
use App\Models\SecurityAuditLog;
use App\Models\User;
use Illuminate\Contracts\Pagination\LengthAwarePaginator;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Log;

class SecurityAuditService
{
    public const EVENT_LOGIN_FAILED = 'auth.login_failed';

    public const EVENT_LOGIN_REPEATED_FAILURES = 'auth.login_repeated_failures';

    public const EVENT_LOGIN_BLOCKED_INACTIVE = 'auth.login_blocked_inactive';

    public const EVENT_PIN_FAILED = 'auth.pin_failed';

    public const EVENT_PASSWORD_RESET_REQUESTED = 'auth.password_reset_requested';

    public const EVENT_PASSWORD_RESET_FAILED = 'auth.password_reset_failed';

    public const EVENT_PASSWORD_RESET_COMPLETED = 'auth.password_reset_completed';

    public const EVENT_ACTIVATION_TOKEN_FAILED = 'auth.activation_token_failed';

    public const EVENT_OAUTH_STATE_FAILED = 'auth.oauth_state_failed';

    public const EVENT_ACCESS_FORBIDDEN = 'access.forbidden';

    public const EVENT_IDOR_BLOCKED = 'access.idor_blocked';

    public const EVENT_RATE_LIMITED = 'security.rate_limited';

    public const EVENT_USER_ROLE_CHANGED = 'admin.user_role_changed';

    public const EVENT_USER_STATUS_CHANGED = 'admin.user_status_changed';

    public const EVENT_USER_DELETED = 'admin.user_deleted';

    public const EVENT_PATIENT_PORTAL_PASSWORD_RESET = 'admin.patient_portal_password_reset';

    public const EVENT_TIME_ENTRY_ADJUSTED = 'admin.time_entry_adjusted';

    public const EVENT_RECORD_CORRECTION_APPLIED = 'clinical.record_correction_applied';

    public const BRUTE_FORCE_THRESHOLD = 3;

    public const BRUTE_FORCE_WINDOW_MINUTES = 10;

    /**
     * Records a sanitized security event to both the dedicated `security` log channel
     * and the `security_audit_logs` table (without ever storing passwords, PINs, tokens, CPFs, or clinical text).
     *
     * @param  array<string, mixed>  $metadata
     */
    public function record(
        string $eventType,
        string $severity = SecurityAuditLog::SEVERITY_WARNING,
        array $metadata = [],
        ?User $actor = null,
        ?Request $request = null,
    ): ?SecurityAuditLog {
        $req = $request ?? (app()->bound('request') ? request() : null);
        $resolvedUser = $actor ?? ($req?->user() instanceof User ? $req->user() : null);
        $normalizedSeverity = in_array($severity, SecurityAuditLog::SEVERITIES, true)
            ? $severity
            : SecurityAuditLog::SEVERITY_WARNING;

        $sanitizedMetadata = SensitiveDataSanitizerProcessor::sanitizeArray($metadata);
        $ipAddress = $req?->ip() ? mb_substr((string) $req->ip(), 0, 45) : null;
        $userAgent = $req?->userAgent() ? mb_substr((string) $req->userAgent(), 0, 512) : null;
        $route = $req ? mb_substr($req->method().' /'.ltrim($req->path(), '/'), 0, 255) : null;

        $logLevel = match ($normalizedSeverity) {
            SecurityAuditLog::SEVERITY_CRITICAL => 'critical',
            SecurityAuditLog::SEVERITY_WARNING => 'warning',
            default => 'info',
        };

        try {
            Log::channel('security')->log($logLevel, "[SECURITY] {$eventType}", [
                'severity' => $normalizedSeverity,
                'user_id' => $resolvedUser?->id,
                'ip_address' => $ipAddress,
                'route' => $route,
                'metadata' => $sanitizedMetadata,
            ]);
        } catch (\Throwable) {
            // Never allow log-channel I/O errors to break request handling.
        }

        try {
            return SecurityAuditLog::create([
                'event_type' => $eventType,
                'severity' => $normalizedSeverity,
                'user_id' => $resolvedUser?->id,
                'ip_address' => $ipAddress,
                'user_agent' => $userAgent,
                'route' => $route,
                'metadata' => $sanitizedMetadata,
                'created_at' => now(),
            ]);
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * Records a failed login attempt and escalates to a critical `auth.login_repeated_failures`
     * alert when repeated failures occur from the same IP or target user within 10 minutes.
     */
    public function recordLoginFailure(
        string $identifier,
        string $reason = 'invalid_credentials',
        ?User $matchedUser = null,
        ?Request $request = null,
    ): void {
        $req = $request ?? (app()->bound('request') ? request() : null);
        $ipAddress = $req?->ip();

        $this->record(
            eventType: self::EVENT_LOGIN_FAILED,
            severity: SecurityAuditLog::SEVERITY_WARNING,
            metadata: [
                'identifier_hint' => SensitiveDataSanitizerProcessor::maskIdentifier($identifier),
                'reason' => $reason,
                'target_user_id' => $matchedUser?->id,
            ],
            actor: $matchedUser,
            request: $req,
        );

        try {
            $windowStart = now()->subMinutes(self::BRUTE_FORCE_WINDOW_MINUTES);
            $recentFailuresQuery = SecurityAuditLog::query()
                ->where('event_type', self::EVENT_LOGIN_FAILED)
                ->where('created_at', '>=', $windowStart);

            if ($matchedUser !== null && $ipAddress !== null) {
                $recentFailuresQuery->where(function ($q) use ($matchedUser, $ipAddress): void {
                    $q->where('ip_address', $ipAddress)
                        ->orWhere('user_id', $matchedUser->id);
                });
            } elseif ($ipAddress !== null) {
                $recentFailuresQuery->where('ip_address', $ipAddress);
            } elseif ($matchedUser !== null) {
                $recentFailuresQuery->where('user_id', $matchedUser->id);
            } else {
                return;
            }

            $failureCount = $recentFailuresQuery->count();

            if ($failureCount >= self::BRUTE_FORCE_THRESHOLD) {
                $this->record(
                    eventType: self::EVENT_LOGIN_REPEATED_FAILURES,
                    severity: SecurityAuditLog::SEVERITY_CRITICAL,
                    metadata: [
                        'identifier_hint' => SensitiveDataSanitizerProcessor::maskIdentifier($identifier),
                        'failure_count' => $failureCount,
                        'window_minutes' => self::BRUTE_FORCE_WINDOW_MINUTES,
                    ],
                    actor: $matchedUser,
                    request: $req,
                );
            }
        } catch (\Throwable) {
            // Non-blocking audit escalation.
        }
    }

    /**
     * @param  array<string, mixed>  $filters
     * @return LengthAwarePaginator<int, SecurityAuditLog>
     */
    public function paginate(array $filters = [], int $perPage = 25): LengthAwarePaginator
    {
        $query = SecurityAuditLog::query()->with('user:id,name,email');

        if (! empty($filters['event_type'])) {
            $query->where('event_type', (string) $filters['event_type']);
        }

        if (! empty($filters['severity'])) {
            $query->where('severity', (string) $filters['severity']);
        }

        if (! empty($filters['user_id'])) {
            $query->where('user_id', (int) $filters['user_id']);
        }

        if (! empty($filters['ip_address'])) {
            $query->where('ip_address', (string) $filters['ip_address']);
        }

        if (! empty($filters['from'])) {
            $query->where('created_at', '>=', (string) $filters['from']);
        }

        if (! empty($filters['to'])) {
            $query->where('created_at', '<=', (string) $filters['to']);
        }

        return $query
            ->orderByDesc('created_at')
            ->paginate(max(1, min(100, $perPage)));
    }
}
