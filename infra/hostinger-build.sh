#!/usr/bin/env sh
# Build one app of this monorepo on Hostinger's managed Node.js hosting:  sh infra/hostinger-build.sh api|web
# Called by the root package.json scripts build:api / build:web (set as the app's build command in hPanel).
#
# Hostinger installs with NODE_ENV=production, which skips devDependencies — TypeScript, @types/*, the Nest CLI and
# vitest. Without them the shared package fails to build and the API/web lose its types ("Parameter implicitly has an
# 'any' type"). So this re-installs with devDependencies first, then builds in dependency order.
set -eu
APP="${1:?usage: hostinger-build.sh api|web}"
cd "$(dirname "$0")/.."

echo "==> Installing dependencies for $APP (including devDependencies needed to build; the mobile app is skipped)"
pnpm install --frozen-lockfile --prod=false --filter "@drillex/$APP..."

echo "==> Building the shared package"
pnpm --filter @drillex/shared build

case "$APP" in
  api)
    echo "==> Building the API"
    pnpm --filter @drillex/api exec prisma generate
    pnpm --filter @drillex/api build
    echo "==> Applying database migrations"
    pnpm --filter @drillex/api exec prisma migrate deploy
    ;;
  web)
    echo "==> Building the web app"
    pnpm --filter @drillex/web build
    # Standalone output does not include static assets; copy them next to the standalone server.
    cd apps/web
    mkdir -p public
    rm -rf .next/standalone/apps/web/.next/static .next/standalone/apps/web/public
    cp -r .next/static .next/standalone/apps/web/.next/static
    cp -r public .next/standalone/apps/web/public
    ;;
  *) echo "unknown app: $APP (expected api or web)" >&2; exit 1 ;;
esac
echo "==> Build of $APP finished"
