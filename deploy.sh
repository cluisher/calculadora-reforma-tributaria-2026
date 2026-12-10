#!/usr/bin/env bash
# Publica la calculadora en Cloudflare Pages.
# Requiere haber iniciado sesión con: npx wrangler login
set -euo pipefail

cd "$(dirname "$0")"

PROJECT="calculadora-reforma-2026"
BRANCH="${1:-main}"

if command -v wrangler >/dev/null 2>&1; then
  WRANGLER=(wrangler)
else
  WRANGLER=(npx --yes wrangler)
fi

rm -rf dist
mkdir -p dist
cp index.html styles.css app.js _headers manifest.webmanifest sw.js dist/
cp -r assets dist/

"${WRANGLER[@]}" pages deploy dist \
  --project-name "$PROJECT" \
  --branch "$BRANCH" \
  --commit-dirty=true
