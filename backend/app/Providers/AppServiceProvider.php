<?php

namespace App\Providers;

use App\Models\PersonalAccessToken;
use App\Observers\DomainCacheObserver;
use App\Support\DomainCache;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\URL;
use Illuminate\Support\ServiceProvider;
use Laravel\Sanctum\Sanctum;

class AppServiceProvider extends ServiceProvider
{
    /**
     * Register any application services.
     */
    public function register(): void
    {
        $this->app->singleton(DomainCache::class);
    }

    /**
     * Bootstrap any application services.
     */
    public function boot(): void
    {
        Sanctum::usePersonalAccessTokenModel(PersonalAccessToken::class);

        RateLimiter::for('auth-login', static function (Request $request): Limit {
            $identifier = strtolower(trim((string) ($request->input('identifier') ?? $request->input('email') ?? '')));

            return Limit::perMinute(5)->by($identifier.'|'.$request->ip());
        });

        RateLimiter::for('auth-password-reset', static function (Request $request): Limit {
            $email = strtolower(trim((string) $request->input('email', '')));

            return Limit::perMinute(3)->by($email.'|'.$request->ip());
        });

        RateLimiter::for('auth-register', static fn (Request $request): Limit => Limit::perHour(5)->by((string) $request->ip()));

        RateLimiter::for('auth-pin', static fn (Request $request): Limit => Limit::perMinute(5)->by((string) ($request->user()?->id ?? 'guest').'|'.$request->ip()));

        RateLimiter::for('uploads', static fn (Request $request): Limit => Limit::perMinute(20)->by('upload:'.($request->user()?->id ?? $request->ip())));

        RateLimiter::for('api-general', static fn (Request $request): Limit => $request->user() !== null
            ? Limit::perMinute(120)->by('user:'.$request->user()->id)
            : Limit::perMinute(60)->by('ip:'.$request->ip()));

        // Block destructive artisan commands (migrate:fresh, db:wipe, migrate:reset) in production
        DB::prohibitDestructiveCommands($this->app->isProduction());

        if ($this->app->isProduction()) {
            URL::forceScheme('https');

            if (! $this->app->runningInConsole()) {
                if (empty(config('app.key'))) {
                    Log::critical('APP_KEY ausente em ambiente de produção.');
                    throw new \RuntimeException('Configuração de criptografia do servidor incompleta.');
                }

                if (config('app.debug') === true) {
                    Log::warning('SECURITY: APP_DEBUG está ativo em ambiente de produção. Defina APP_DEBUG=false imediatamente.');
                }
            }
        }

        foreach (array_keys(DomainCacheObserver::MODEL_DOMAINS) as $modelClass) {
            $modelClass::observe(DomainCacheObserver::class);
        }
    }
}
