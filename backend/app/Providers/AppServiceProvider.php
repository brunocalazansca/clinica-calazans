<?php

namespace App\Providers;

use App\Models\PersonalAccessToken;
use App\Observers\DomainCacheObserver;
use App\Support\DomainCache;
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

        foreach (array_keys(DomainCacheObserver::MODEL_DOMAINS) as $modelClass) {
            $modelClass::observe(DomainCacheObserver::class);
        }
    }
}
