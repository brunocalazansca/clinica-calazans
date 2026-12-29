<?php

namespace App\Support;

use App\Models\User;
use Closure;
use Illuminate\Contracts\Cache\Repository as CacheRepository;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

/**
 * Write-invalidated, versioned domain cache service.
 *
 * Works uniformly across Redis (production), File (local dev), Database (Supabase Postgres),
 * and Array (PHPUnit) without depending on `Cache::tags()`.
 *
 * Security invariants:
 * - NEVER cache `/api/auth/*`, PIN endpoints, password resets, or S3 signed URLs (`/exams/{exam}/open`).
 * - Always scope RBAC-sensitive reads by `role` + `user_id` via `userScope()`.
 * - Store ONLY plain arrays / scalars (compatible with Laravel 13 `serializable_classes => false`).
 */
final class DomainCache
{
    public const DEFAULT_TTL_SECONDS = 86400; // 24 hours — invalidated immediately on any write

    public const DOMAIN_PATIENTS = 'patients';

    public const DOMAIN_EMPLOYEES = 'employees';

    public const DOMAIN_DOCTORS = 'doctors';

    public const DOMAIN_SCHEDULES = 'schedules';

    public const DOMAIN_APPOINTMENTS = 'appointments';

    public const DOMAIN_EXAMS = 'exams';

    public const DOMAIN_FINANCE = 'finance';

    public const DOMAIN_CASH_CLOSINGS = 'cash_closings';

    public const DOMAIN_TIME_TRACKING = 'time_tracking';

    public const DOMAIN_DAYS_OFF = 'days_off';

    public const DOMAIN_SALARY_ADVANCES = 'salary_advances';

    public const DOMAIN_DASHBOARD = 'dashboard';

    public const DOMAIN_QUEUE = 'queue';

    public const DOMAIN_VISITS = 'visits';

    public const DOMAIN_PROTOCOLS = 'protocols';

    public const DOMAIN_CLINICAL_DOCUMENTS = 'clinical_documents';

    public const DOMAIN_REVIEWS = 'reviews';

    public const DOMAIN_CORRECTIONS = 'corrections';

    public const DOMAIN_MEDICATIONS = 'medications';

    /**
     * Domain dependency map: writing to a primary domain also bumps its dependents.
     *
     * @var array<string, list<string>>
     */
    private const DEPENDENTS = [
        self::DOMAIN_PATIENTS => [
            self::DOMAIN_APPOINTMENTS,
            self::DOMAIN_EXAMS,
            self::DOMAIN_FINANCE,
            self::DOMAIN_QUEUE,
            self::DOMAIN_VISITS,
            self::DOMAIN_CLINICAL_DOCUMENTS,
            self::DOMAIN_DASHBOARD,
        ],
        self::DOMAIN_EMPLOYEES => [
            self::DOMAIN_TIME_TRACKING,
            self::DOMAIN_DAYS_OFF,
            self::DOMAIN_SALARY_ADVANCES,
            self::DOMAIN_DASHBOARD,
        ],
        self::DOMAIN_DOCTORS => [
            self::DOMAIN_SCHEDULES,
            self::DOMAIN_APPOINTMENTS,
            self::DOMAIN_EXAMS,
            self::DOMAIN_QUEUE,
            self::DOMAIN_VISITS,
            self::DOMAIN_CLINICAL_DOCUMENTS,
        ],
        self::DOMAIN_SCHEDULES => [
            self::DOMAIN_APPOINTMENTS,
            self::DOMAIN_DAYS_OFF,
            self::DOMAIN_DASHBOARD,
        ],
        self::DOMAIN_APPOINTMENTS => [
            self::DOMAIN_DASHBOARD,
        ],
        self::DOMAIN_EXAMS => [
            self::DOMAIN_QUEUE,
            self::DOMAIN_VISITS,
            self::DOMAIN_DASHBOARD,
        ],
        self::DOMAIN_QUEUE => [
            self::DOMAIN_DASHBOARD,
        ],
        self::DOMAIN_FINANCE => [
            self::DOMAIN_CASH_CLOSINGS,
            self::DOMAIN_DASHBOARD,
        ],
        self::DOMAIN_CASH_CLOSINGS => [
            self::DOMAIN_DASHBOARD,
        ],
        self::DOMAIN_TIME_TRACKING => [
            self::DOMAIN_DASHBOARD,
        ],
        self::DOMAIN_DAYS_OFF => [
            self::DOMAIN_TIME_TRACKING,
            self::DOMAIN_DASHBOARD,
        ],
        self::DOMAIN_SALARY_ADVANCES => [
            self::DOMAIN_DASHBOARD,
        ],
        self::DOMAIN_VISITS => [
            self::DOMAIN_REVIEWS,
            self::DOMAIN_CORRECTIONS,
        ],
        self::DOMAIN_CLINICAL_DOCUMENTS => [
            self::DOMAIN_VISITS,
            self::DOMAIN_REVIEWS,
            self::DOMAIN_CORRECTIONS,
        ],
        self::DOMAIN_REVIEWS => [
            self::DOMAIN_VISITS,
            self::DOMAIN_CLINICAL_DOCUMENTS,
        ],
        self::DOMAIN_CORRECTIONS => [
            self::DOMAIN_VISITS,
            self::DOMAIN_CLINICAL_DOCUMENTS,
        ],
    ];

    public function __construct(
        private readonly ?CacheRepository $store = null,
    ) {}

    /**
     * Reads from cache or computes & stores plain serializable data for the given domain(s).
     *
     * @template T
     *
     * @param  string|list<string>  $domains
     * @param  array<string, mixed>  $scope
     * @param  Closure(): T  $resolver
     * @return T
     */
    public function remember(
        string|array $domains,
        string $operation,
        array $scope,
        Closure $resolver,
        int $ttlSeconds = self::DEFAULT_TTL_SECONDS,
    ): mixed {
        $key = $this->buildKey($domains, $operation, $scope);

        return $this->cache()->remember($key, $ttlSeconds, $resolver);
    }

    /**
     * Caches a standardized ApiResponse::success payload (`data` + optional `meta`) as plain arrays.
     *
     * @param  string|list<string>  $domains
     * @param  array<string, mixed>  $scope
     * @param  Closure(): array{data: mixed, meta?: array<string, mixed>}  $resolver
     */
    public function rememberApiResponse(
        string|array $domains,
        string $operation,
        array $scope,
        Closure $resolver,
        string $message = 'OK',
        int $ttlSeconds = self::DEFAULT_TTL_SECONDS,
    ): JsonResponse {
        /** @var array{data: mixed, meta?: array<string, mixed>} $payload */
        $payload = $this->remember($domains, $operation, $scope, $resolver, $ttlSeconds);

        return ApiResponse::success(
            $payload['data'] ?? null,
            $message,
            200,
            $payload['meta'] ?? [],
        );
    }

    /**
     * Builds an RBAC-safe user scope segment so responses tailored per role/user
     * can NEVER leak across accounts or roles.
     *
     * @return array{role: string, user_id: int|string}
     */
    public static function userScope(User $user): array
    {
        return [
            'role' => $user->primaryRole(),
            'user_id' => $user->id,
        ];
    }

    /**
     * Extracts normalized pagination and filter scope from an incoming Request.
     *
     * @param  list<string>  $filterKeys
     * @return array<string, mixed>
     */
    public static function requestScope(Request $request, array $filterKeys = [], ?User $rbacUser = null): array
    {
        $scope = [
            'page' => (int) $request->integer('page', 1),
            'per_page' => (int) $request->integer('per_page', 25),
            'filters' => $request->only($filterKeys),
        ];

        if ($rbacUser !== null) {
            $scope['rbac'] = self::userScope($rbacUser);
        }

        return $scope;
    }

    /**
     * Increments the version of a domain and all its dependent domains.
     */
    public function bump(string $domain): void
    {
        $targets = array_values(array_unique([
            $domain,
            ...(self::DEPENDENTS[$domain] ?? []),
        ]));

        $this->bumpMany($targets);
    }

    /**
     * Increments the version counter for each listed domain.
     *
     * @param  list<string>  $domains
     */
    public function bumpMany(array $domains): void
    {
        $cache = $this->cache();

        foreach (array_values(array_unique($domains)) as $domain) {
            $versionKey = $this->versionKey($domain);
            $current = (int) $cache->get($versionKey, 1);
            $cache->forever($versionKey, $current + 1);
        }
    }

    /**
     * Returns the current version integer for a domain.
     */
    public function version(string $domain): int
    {
        return (int) $this->cache()->get($this->versionKey($domain), 1);
    }

    /**
     * Builds a deterministic, version-prefixed cache key.
     *
     * @param  string|list<string>  $domains
     * @param  array<string, mixed>  $scope
     */
    public function buildKey(string|array $domains, string $operation, array $scope): string
    {
        $list = is_array($domains) ? $domains : [$domains];
        sort($list);

        $versions = [];
        foreach ($list as $domain) {
            $versions[] = $domain.'='.$this->version($domain);
        }

        $normalizedScope = $this->normalizeScope($scope);
        $hash = hash('sha256', (string) json_encode($normalizedScope, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

        return sprintf(
            'domain_cache:%s:%s:%s',
            implode('|', $versions),
            $operation,
            $hash,
        );
    }

    private function versionKey(string $domain): string
    {
        return 'cache_version:'.$domain;
    }

    /**
     * Recursively sorts associative arrays so equivalent filter orders produce the same cache key.
     *
     * @param  array<mixed>  $value
     * @return array<mixed>
     */
    private function normalizeScope(array $value): array
    {
        $isList = array_is_list($value);

        foreach ($value as $k => $v) {
            if (is_array($v)) {
                $value[$k] = $this->normalizeScope($v);
            }
        }

        if (! $isList) {
            ksort($value);
        }

        return $value;
    }

    private function cache(): CacheRepository
    {
        return $this->store ?? Cache::store();
    }
}
