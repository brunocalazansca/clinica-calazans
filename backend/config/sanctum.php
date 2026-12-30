<?php

use Illuminate\Cookie\Middleware\EncryptCookies;
use Illuminate\Foundation\Http\Middleware\ValidateCsrfToken;
use Laravel\Sanctum\Http\Middleware\AuthenticateSession;

$statefulDomains = array_values(array_unique(array_filter(
    array_map('trim', explode(',', (string) env('SANCTUM_STATEFUL_DOMAINS', ''))),
    static fn (string $domain): bool => $domain !== '' && $domain !== '*',
)));

return [

    /*
    |--------------------------------------------------------------------------
    | Stateful Domains
    |--------------------------------------------------------------------------
    |
    | Only explicitly trusted domains configured in SANCTUM_STATEFUL_DOMAINS
    | are listed here. By default the API authenticates exclusively via
    | Authorization: Bearer tokens without cookie fallback.
    |
    */

    'stateful' => $statefulDomains,

    /*
    |--------------------------------------------------------------------------
    | Sanctum Guards
    |--------------------------------------------------------------------------
    |
    | Empty array enforces strict Bearer-token authentication on `auth:sanctum`
    | API routes, preventing any silent fallback to unverified `web` session
    | cookies without CSRF protection.
    |
    */

    'guard' => [],

    /*
    |--------------------------------------------------------------------------
    | Expiration Minutes
    |--------------------------------------------------------------------------
    */

    'expiration' => env('SANCTUM_EXPIRATION') !== null ? (int) env('SANCTUM_EXPIRATION') : null,

    /*
    |--------------------------------------------------------------------------
    | Token Prefix
    |--------------------------------------------------------------------------
    */

    'token_prefix' => env('SANCTUM_TOKEN_PREFIX', ''),

    /*
    |--------------------------------------------------------------------------
    | Sanctum Middleware
    |--------------------------------------------------------------------------
    */

    'middleware' => [
        'authenticate_session' => AuthenticateSession::class,
        'encrypt_cookies' => EncryptCookies::class,
        'validate_csrf_token' => ValidateCsrfToken::class,
    ],

];
