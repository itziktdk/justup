#!/usr/bin/env bash
# Post-deploy checks for Azure Static Web Apps (built Vite output live on CDN).
set -euo pipefail

SWA_URL="${SWA_URL:-}"
GATEWAY="${GATEWAY:-}"
if [ -z "$SWA_URL" ]; then
  SWA_URL=$(az staticwebapp show -n swa-justup-prod -g "${AZURE_RG:-rg-justup-prod}" --query defaultHostname -o tsv)
  SWA_URL="https://${SWA_URL}"
fi
SWA_URL="${SWA_URL%/}"

echo "SWA smoke target: $SWA_URL"

INDEX=""
for attempt in $(seq 1 12); do
  INDEX=$(curl -fsS "${SWA_URL}/" || true)
  if echo "$INDEX" | grep -qE 'src="/assets/[^"]+\.js"'; then
    echo "Built index.html ready (attempt $attempt)"
    break
  fi
  echo "Waiting for SWA CDN to serve production index (attempt $attempt/12)..."
  sleep 10
done
if echo "$INDEX" | grep -qE '/src/|\.tsx'; then
  echo "::error::index.html still references dev sources (/src/ or .tsx)"
  echo "$INDEX" | head -20
  exit 1
fi
if ! echo "$INDEX" | grep -qE 'src="/assets/[^"]+\.js"'; then
  echo "::error::index.html missing bundled JS under /assets/"
  echo "$INDEX" | head -25
  exit 1
fi

check_asset() {
  local path="$1"
  local expect_ct="$2"
  local code ct
  code=$(curl -sS -o /tmp/swa-body -w "%{http_code}" "${SWA_URL}${path}")
  ct=$(curl -sSI "${SWA_URL}${path}" | awk -F': ' 'tolower($1)=="content-type"{print $2}' | tr -d '\r' | head -1)
  if [ "$code" != "200" ]; then
    echo "::error::${path} HTTP ${code}"
    exit 1
  fi
  if [ -n "$expect_ct" ] && ! echo "$ct" | grep -qi "$expect_ct"; then
    echo "::error::${path} content-type '${ct}' expected match '${expect_ct}'"
    exit 1
  fi
  echo "OK ${path} ($ct)"
}

check_asset "/manifest.webmanifest" "manifest\|json\|octet-stream"
check_asset "/favicon.svg" "svg"
check_asset "/assets/logo-mascot.png" "image"

while IFS= read -r asset; do
  [ -z "$asset" ] && continue
  case "$asset" in
    *.js) check_asset "$asset" "javascript" ;;
    *.css) check_asset "$asset" "css" ;;
    *) check_asset "$asset" "" ;;
  esac
done < <(echo "$INDEX" | grep -oE '(src|href)="(/assets/[^"]+)"' | sed -E 's/.*="(\/[^"]+)"/\1/' | sort -u)

if [ -n "$GATEWAY" ]; then
  GATEWAY="${GATEWAY%/}"
  ORIGIN="$SWA_URL"
  echo "APIM CORS smoke (justup-web) origin=$ORIGIN"
  curl -fsS -X OPTIONS "${GATEWAY}/api/v1/health" \
    -H "Origin: ${ORIGIN}" \
    -H "Access-Control-Request-Method: GET" | head -c 200 || true
  curl -fsS "${GATEWAY}/api/v1/health" -H "Origin: ${ORIGIN}"
  echo ""
fi

echo "SWA asset smoke passed."