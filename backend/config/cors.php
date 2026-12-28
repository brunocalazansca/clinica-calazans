<?php

return [

    /*
    |--------------------------------------------------------------------------
    | Cross-Origin Resource Sharing (CORS) Configuration
    |--------------------------------------------------------------------------
    |
    | Allows the React SPA frontend (Vite local dev and production FRONTEND_URL)
    | to communicate with the Laravel API using Bearer tokens or Sanctum cookies.
    |
    */

    'paths' => ['api/*', 'sanctum/csrf-cookie'],

    'allowed_methods' => ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],

    'allowed_origins' => array_values(array_unique(array_filter(array_map(
        static fn (?string $origin): string => rtrim(trim((string) $origin), '/'),
        [
            'http://localhost:5173',
            'http://127.0.0.1:5173',
            env('FRONTEND_URL'),
            ...explode(',', (string) env('CORS_ALLOWED_ORIGINS', '')),
        ],
    )))),

    'allowed_origins_patterns' => [],

    'allowed_headers' => [
        'Authorization',
        'Content-Type',
        'Accept',
        'X-Requested-With',
        'X-XSRF-TOKEN',
    ],

    'exposed_headers' => [
        'Content-Disposition',
    ],

    'max_age' => 86400,

    'supports_credentials' => true,

];
