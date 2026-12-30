<?php

namespace App\Logging;

use Monolog\LogRecord;
use Monolog\Processor\ProcessorInterface;

class SensitiveDataSanitizerProcessor implements ProcessorInterface
{
    /**
     * Context/metadata keys whose values must never be written to logs or audit tables.
     *
     * @var list<string>
     */
    private const REDACTED_KEYS = [
        'password',
        'password_confirmation',
        'current_password',
        'new_password',
        'portal_password',
        'portal_password_encrypted',
        'pin',
        'quick_pin',
        'quick_pin_hash',
        'token',
        'dev_token',
        'access_token',
        'refresh_token',
        'remember_token',
        'token_hash',
        'authorization',
        'secret',
        'client_secret',
        'google_id',
        'cpf',
        'anamnesis',
        'physical_exam',
        'diagnosis',
        'conduct',
        'chief_complaint',
        'content',
        'previous_snapshot',
        'new_snapshot',
        'changes',
    ];

    public function __invoke(LogRecord $record): LogRecord
    {
        return $record->with(
            message: self::sanitizeString($record->message),
            context: self::sanitizeArray($record->context),
            extra: self::sanitizeArray($record->extra),
        );
    }

    /**
     * @param  array<mixed>  $data
     * @return array<mixed>
     */
    public static function sanitizeArray(array $data): array
    {
        $sanitized = [];

        foreach ($data as $key => $value) {
            $normalizedKey = is_string($key) ? strtolower(trim($key)) : '';

            if ($normalizedKey !== '' && self::isSensitiveKey($normalizedKey)) {
                $sanitized[$key] = '[REDACTED]';

                continue;
            }

            if (is_array($value)) {
                $sanitized[$key] = self::sanitizeArray($value);
            } elseif (is_string($value)) {
                $sanitized[$key] = self::sanitizeString($value);
            } elseif ($value instanceof \Throwable) {
                $sanitized[$key] = [
                    'exception' => $value::class,
                    'message' => self::sanitizeString($value->getMessage()),
                    'code' => $value->getCode(),
                ];
            } else {
                $sanitized[$key] = $value;
            }
        }

        return $sanitized;
    }

    public static function sanitizeString(string $value): string
    {
        if ($value === '') {
            return $value;
        }

        // Mask Bearer tokens
        $cleaned = preg_replace(
            '/Bearer\s+[A-Za-z0-9|._\-~+\/=]+/i',
            'Bearer [REDACTED]',
            $value,
        ) ?? $value;

        // Mask formatted Brazilian CPFs (000.000.000-00)
        $cleaned = preg_replace(
            '/\b\d{3}\.\d{3}\.\d{3}-\d{2}\b/',
            '***.***.***-**',
            $cleaned,
        ) ?? $cleaned;

        // Mask sensitive key=value or key: value pairs in DSNs, SQL or query strings
        $cleaned = preg_replace(
            '/\b(password|passwd|pwd|pin|quick_pin_hash|token|secret|client_secret|authorization)\s*([=:])\s*([^\s,&\'"\)]+)/i',
            '$1$2[REDACTED]',
            $cleaned,
        ) ?? $cleaned;

        return $cleaned;
    }

    /**
     * Masks a login identifier so failed login logs never store full CPFs or accidental passwords.
     */
    public static function maskIdentifier(string $identifier): string
    {
        $trimmed = trim($identifier);
        if ($trimmed === '') {
            return '[empty]';
        }

        if (str_contains($trimmed, '@')) {
            [$local, $domain] = explode('@', strtolower($trimmed), 2);
            $prefix = mb_substr($local, 0, min(2, mb_strlen($local)));

            return $prefix.'***@'.$domain;
        }

        $digits = preg_replace('/\D+/', '', $trimmed) ?? '';
        if (strlen($digits) === 11 && preg_match('/^[\d.\-\/\s]+$/', $trimmed) === 1) {
            return '***.***.***-'.substr($digits, -2);
        }

        $prefix = mb_substr($trimmed, 0, min(3, mb_strlen($trimmed)));

        return $prefix.'***';
    }

    private static function isSensitiveKey(string $normalizedKey): bool
    {
        if (in_array($normalizedKey, self::REDACTED_KEYS, true)) {
            return true;
        }

        foreach (['password', 'secret', 'token', 'pin_hash', 'authorization'] as $needle) {
            if (str_contains($normalizedKey, $needle)) {
                return true;
            }
        }

        return false;
    }
}
