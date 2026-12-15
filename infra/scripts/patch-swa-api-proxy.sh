#!/usr/bin/env bash
# Copy staticwebapp.config.json into dist; do not rewrite /api (breaks POST on managed Functions).
set -euo pipefail
SRC="${1:-web/public/staticwebapp.config.json}"
OUT="${2:-web/dist/staticwebapp.config.json}"

mkdir -p "$(dirname "$OUT")"
cp "$SRC" "$OUT"
echo "SWA config copied (API via managed function staticwebapp-api/v1/{*path})"