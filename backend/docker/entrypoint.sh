#!/usr/bin/env bash
set -euo pipefail

PORT="${PORT:-10000}"

# Fail-fast security checks in production (Railway / Render)
if [ "${APP_ENV:-production}" = "production" ]; then
    if [ -z "${APP_KEY:-}" ]; then
        echo "[entrypoint][FATAL] APP_KEY must be set in production environment variables." >&2
        exit 1
    fi
    if [ "${APP_DEBUG:-false}" = "true" ] || [ "${APP_DEBUG:-false}" = "1" ]; then
        echo "[entrypoint][SECURITY] Forcing APP_DEBUG=false in production container." >&2
        export APP_DEBUG=false
    fi
fi

# Bind Apache to Railway/Render dynamic $PORT
sed -ri "s/Listen [0-9]+/Listen ${PORT}/g" /etc/apache2/ports.conf
sed -ri "s/<VirtualHost \*:[0-9]+>/<VirtualHost *:${PORT}>/g" /etc/apache2/sites-available/000-default.conf

# Ensure runtime writable directories exist
mkdir -p \
    /var/www/html/storage/framework/cache/data \
    /var/www/html/storage/framework/sessions \
    /var/www/html/storage/framework/views \
    /var/www/html/storage/logs \
    /var/www/html/bootstrap/cache

chown -R www-data:www-data /var/www/html/storage /var/www/html/bootstrap/cache
chmod -R ug+rwx /var/www/html/storage /var/www/html/bootstrap/cache

# Build fresh production caches from runtime environment variables
php artisan config:clear --no-interaction
php artisan config:cache --no-interaction
php artisan route:cache --no-interaction
php artisan view:cache --no-interaction

# Run pending database migrations & ensure default admin unless explicitly disabled
if [ "${RUN_MIGRATIONS:-true}" = "true" ]; then
    echo "[entrypoint] Running database migrations..."
    php artisan migrate --force --no-interaction
    echo "[entrypoint] Ensuring default RBAC roles and admin user..."
    php artisan db:seed --class=AdminUserSeeder --force --no-interaction
fi

# Re-apply ownership AFTER artisan cache/migrate/seed (which run as root) so Apache (www-data) can write cache & sessions
chown -R www-data:www-data /var/www/html/storage /var/www/html/bootstrap/cache
chmod -R ug+rwx /var/www/html/storage /var/www/html/bootstrap/cache

echo "[entrypoint] Starting Apache on port ${PORT}..."
exec apache2-foreground
