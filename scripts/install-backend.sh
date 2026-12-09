#!/usr/bin/env bash
# Builds a complete Laravel 11 app in backend/ around the module files that already live there.
set -e
cd "$(dirname "$0")/.."
command -v composer >/dev/null || { echo "Composer is required."; exit 1; }

if [ ! -f backend/artisan ]; then
  composer create-project laravel/laravel:^13.0 .laravel-skeleton --prefer-dist --no-interaction
  # copy the Laravel skeleton WITHOUT overwriting the module files already in backend/
  if command -v rsync >/dev/null; then
    rsync -a --ignore-existing .laravel-skeleton/ backend/
  else
    cp -Rn .laravel-skeleton/. backend/ || true
  fi
  rm -rf .laravel-skeleton
fi

cd backend
composer require laravel/sanctum --no-interaction
php artisan vendor:publish --provider="Laravel\Sanctum\SanctumServiceProvider" --no-interaction
[ -f .env ] || cp .env.example .env
php artisan key:generate
echo "Backend ready. Now edit backend/.env (MySQL), then run: php artisan migrate"
