<?php

namespace App\Providers;

use App\Observers\DomainCacheObserver;
use App\Support\DomainCache;
use Illuminate\Support\ServiceProvider;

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
        foreach (array_keys(DomainCacheObserver::MODEL_DOMAINS) as $modelClass) {
            $modelClass::observe(DomainCacheObserver::class);
        }
    }
}
