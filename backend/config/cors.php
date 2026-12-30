<?php

$configuredOrigins = array_values(array_unique(array_filter(
    array_map(
        static fn (?string $origin): string => rtrim(trim((string) $origin), '/'),
        [
            env('FRONTEND_URL'),
            ...explode(',', (string) env('CORS_ALLOWED_ORIGINS', '')),
            ...(in_array(env('APP_ENV', 'production'), ['local', 'testing'], true)
                ? ['http://localhost:5173', 'http://127.0.0.1:5173']
                : []),
        ],
    ),
    static fn (string $origin): bool => $origin !== '' && $origin !== '*',
)));

return [

    /*
    |--------------------------------------------------------------------------
    | Cross-Origin Resource Sharing (CORS) Configuration
    |--------------------------------------------------------------------------
    |
    | Strictly restricts cross-origin API requests to FRONTEND_URL (and optional
    | explicit comma-separated CORS_ALLOWED_ORIGINS). Wildcard '*' is blocked.
    |
    */

    'paths' => ['api/*', 'sanctum/csrf-cookie'],

    'allowed_methods' => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],

    'allowed_origins' => $configuredOrigins,

    'allowed_origins_patterns' => [],

    'allowed_headers' => [
        'Authorization',
        'Content-Type',
        'Accept',
        'X-Requested-With',
        'X-CSRF-TOKEN',
    ],

    'exposed_headers' => [
        'Content-Disposition',
    ],

    'max_age' => 86400,

    'supports_credentials' => true,

];
