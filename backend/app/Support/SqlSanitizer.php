<?php

namespace App\Support;

final class SqlSanitizer
{
    public const LIKE_ESCAPE_CHAR = '!';

    public const DEFAULT_MAX_SEARCH_LENGTH = 120;

    /**
     * Escapes LIKE/ILIKE wildcards (`%`, `_`) and the escape character (`!`)
     * while stripping NUL bytes and bounding length to prevent wildcard DoS.
     */
    public static function escapeLike(string $term, int $maxLength = self::DEFAULT_MAX_SEARCH_LENGTH): string
    {
        $clean = str_replace("\0", '', trim($term));
        if ($maxLength > 0 && mb_strlen($clean, 'UTF-8') > $maxLength) {
            $clean = mb_substr($clean, 0, $maxLength, 'UTF-8');
        }

        $lower = mb_strtolower($clean, 'UTF-8');

        return str_replace(
            [self::LIKE_ESCAPE_CHAR, '%', '_'],
            [self::LIKE_ESCAPE_CHAR.self::LIKE_ESCAPE_CHAR, self::LIKE_ESCAPE_CHAR.'%', self::LIKE_ESCAPE_CHAR.'_'],
            $lower,
        );
    }

    /**
     * Returns a safely escaped substring `%...%` LIKE binding paired with `ESCAPE '!'`.
     */
    public static function likePattern(string $term, int $maxLength = self::DEFAULT_MAX_SEARCH_LENGTH): string
    {
        return '%'.self::escapeLike($term, $maxLength).'%';
    }

    /**
     * Clamps pagination page size strictly within [min, max] (default 1..100).
     */
    public static function clampPerPage(int $perPage, int $min = 1, int $max = 100): int
    {
        return max($min, min($max, $perPage));
    }

    /**
     * Strictly whitelists dynamic ORDER BY column and direction to prevent SQL injection.
     *
     * @param  list<string>  $allowedColumns
     * @return array{0: string, 1: 'asc'|'desc'}
     */
    public static function resolveSort(
        array $allowedColumns,
        ?string $sortBy,
        ?string $sortDir,
        string $defaultColumn,
        string $defaultDir = 'asc',
    ): array {
        $column = ($sortBy !== null && in_array($sortBy, $allowedColumns, true))
            ? $sortBy
            : $defaultColumn;

        $normalizedDir = strtolower(trim((string) $sortDir));
        $direction = in_array($normalizedDir, ['asc', 'desc'], true)
            ? $normalizedDir
            : (strtolower($defaultDir) === 'desc' ? 'desc' : 'asc');

        return [$column, $direction];
    }
}
