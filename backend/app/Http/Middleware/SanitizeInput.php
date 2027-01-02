<?php

namespace App\Http\Middleware;

use Illuminate\Foundation\Http\Middleware\TransformsRequest;

class SanitizeInput extends TransformsRequest
{
    /**
     * Sensitive credential fields that must never be mutated before hashing/verification.
     *
     * @var list<string>
     */
    protected array $except = [
        'password',
        'password_confirmation',
        'current_password',
        'token',
        'pin',
        'quick_pin',
    ];

    /**
     * Strips null bytes, dangerous non-printable C0 control characters, and embedded
     * script/iframe/object/embed tags without corrupting legitimate medical characters
     * (`<`, `>`, `/`, `%`, line breaks, or pt-BR accented characters).
     */
    protected function transform($key, $value): mixed
    {
        if (! is_string($value)) {
            return $value;
        }

        $leafKey = str_contains((string) $key, '.')
            ? substr((string) $key, (int) strrpos((string) $key, '.') + 1)
            : (string) $key;

        if (in_array(strtolower($leafKey), $this->except, true)) {
            return $value;
        }

        return self::sanitizeText($value);
    }

    public static function sanitizeText(string $value): string
    {
        // 1. Strip NUL bytes and dangerous control characters while preserving \t (0x09), \n (0x0A), \r (0x0D)
        $cleaned = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $value) ?? $value;

        // 2. Remove complete <script>, <iframe>, <object>, <style> executable blocks (case-insensitive, multiline)
        $cleaned = preg_replace('/<(script|iframe|object|embed)\b[^>]*>.*?<\/\1>/is', '', $cleaned) ?? $cleaned;

        // 3. Remove any dangling/unclosed executable HTML tags without touching clinical comparisons like "< 100 mg/dL"
        $cleaned = preg_replace('/<\/?(script|iframe|object|embed)\b[^>]*>/i', '', $cleaned) ?? $cleaned;

        return $cleaned;
    }
}
