#!/usr/bin/env bash
# Requires GATEWAY (APIM URL) and optionally APIM subscription key in Ocp-Apim-Subscription-Key env.
set -euo pipefail

GATEWAY="${GATEWAY:-}"
if [ -z "$GATEWAY" ]; then
  echo "::error::GATEWAY not set"
  exit 1
fi
GATEWAY="${GATEWAY%/}"

KEY="${APIM_SUBSCRIPTION_KEY:-}"
CURL_BASE=(curl -sS --connect-timeout 15 --max-time 45)
if [ -n "$KEY" ]; then
  CURL_BASE+=(-H "Ocp-Apim-Subscription-Key: $KEY")
fi

echo "APIM health smoke (expect dbConnected true)"
HCODE=$("${CURL_BASE[@]}" -o /tmp/smoke-health.json -w "%{http_code}" "${GATEWAY}/api/v1/health")
if [ "$HCODE" != "200" ]; then
  echo "::error::health HTTP $HCODE"
  cat /tmp/smoke-health.json
  exit 1
fi
if ! grep -q '"dbConnected"[[:space:]]*:[[:space:]]*true' /tmp/smoke-health.json; then
  echo "::error::/v1/health missing dbConnected:true (Postgres TLS ping)"
  cat /tmp/smoke-health.json
  exit 1
fi
echo "Health dbConnected OK"

EMAIL="smoke-signup+$(date +%s)@justup.ai.test"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
export CI_SYNTHETIC_EMAILS_FILE="${CI_SYNTHETIC_EMAILS_FILE:-${GITHUB_WORKSPACE:-$ROOT}/.ci-synthetic-emails.txt}"
chmod +x "$ROOT/infra/scripts/ci-record-synthetic-email.sh"
"$ROOT/infra/scripts/ci-record-synthetic-email.sh" "$EMAIL"

BODY=$(printf '{"email":"%s","password":"TestPassw0rd!smoke","firstName":"Smoke"}' "$EMAIL")

echo "APIM signup smoke (expect 201 JSON) email=$EMAIL"
CODE=$("${CURL_BASE[@]}" -o /tmp/smoke-signup-full.json -w "%{http_code}" \
  -X POST "${GATEWAY}/api/v1/auth/signup" \
  -H "Content-Type: application/json" \
  -d "$BODY") || CODE=000
echo "HTTP $CODE"
head -c 300 /tmp/smoke-signup-full.json
echo ""

if ! grep -qE '^\s*\{' /tmp/smoke-signup-full.json; then
  echo "::error::signup smoke did not return JSON (HTTP $CODE)"
  exit 1
fi
if [ "$CODE" != "200" ] && [ "$CODE" != "201" ]; then
  echo "::error::signup smoke expected 201, got HTTP $CODE"
  exit 1
fi

echo "Signup smoke OK."