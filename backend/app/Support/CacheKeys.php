<?php

namespace App\Support;

use Illuminate\Support\Facades\Cache;

/**
 * Centralized cache keys, TTLs, and explicit invalidation helpers
 * for frequently read, low-churn clinic domain data.
 */
final class CacheKeys
{
    public const TTL_DASHBOARD_METRICS = 120; // 2 minutes

    public const TTL_EXAM_CATALOG = 1800; // 30 minutes

    public const TTL_DOCTORS = 900; // 15 minutes

    public const TTL_DOCTOR_SCHEDULES = 900; // 15 minutes

    public const TTL_PROTOCOLS = 1800; // 30 minutes

    public const TTL_MEDICATIONS_SUMMARY = 300; // 5 minutes

    public const TTL_AUTH_USER = 300; // 5 minutes

    public const TTL_SANCTUM_LAST_USED = 600; // 10 minutes throttle for last_used_at writes

    public static function dashboardMetrics(string $day, string $scope = 'default'): string
    {
        return "dashboard:metrics:{$day}:{$scope}";
    }

    public static function examCatalogActive(): string
    {
        return 'exam_catalog:active';
    }

    public static function doctorsActive(): string
    {
        return 'doctors:active';
    }

    public static function doctorSchedulesActive(): string
    {
        return 'doctor_schedules:active';
    }

    public static function protocolsActive(): string
    {
        return 'protocols:active';
    }

    public static function medicationsSummary(string $day, string $scope = 'all'): string
    {
        return "medications:summary:{$day}:{$scope}";
    }

    public static function authUser(int|string $userId): string
    {
        return "auth:user:{$userId}";
    }

    public static function authUserVersionKey(int|string $userId): string
    {
        return "auth:user_version:{$userId}";
    }

    public static function authUserVersion(int|string $userId): int
    {
        return (int) Cache::get(self::authUserVersionKey($userId), 1);
    }

    public static function sanctumToken(string $tokenHash): string
    {
        return "sanctum:token:{$tokenHash}";
    }

    public static function sanctumLastUsed(int|string $tokenId): string
    {
        return "sanctum:last_used:{$tokenId}";
    }

    public static function forgetAuthUser(int|string $userId): void
    {
        Cache::forget(self::authUser($userId));
        $versionKey = self::authUserVersionKey($userId);
        Cache::forever($versionKey, ((int) Cache::get($versionKey, 1)) + 1);
    }

    public static function forgetExamCatalog(): void
    {
        Cache::forget(self::examCatalogActive());
    }

    public static function forgetDoctors(): void
    {
        Cache::forget(self::doctorsActive());
    }

    public static function forgetDoctorSchedules(): void
    {
        Cache::forget(self::doctorSchedulesActive());
    }

    public static function forgetProtocols(): void
    {
        Cache::forget(self::protocolsActive());
    }

    public static function forgetMedicationsSummary(?string $day = null): void
    {
        $targetDay = $day ?? now(config('app.timezone', 'America/Sao_Paulo'))->toDateString();

        foreach (['all', 'true', 'false'] as $scope) {
            Cache::forget(self::medicationsSummary($targetDay, $scope));
        }
    }
}
