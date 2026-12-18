#!/usr/bin/env bash
# End-to-end S2/S3 verification inside Azure (private AKS + internal API).
# Calls the Container Apps API on the VNet, not APIM/SWA.
#
# Prerequisites: az login, jq, curl; POSTGRES reachable only from provisioner (tenant state via API).
#
# Usage:
#   export API_BASE_URL="http://<aca-app-fqdn-or-ilb>:8080"   # internal only
#   export TEST_EMAIL="e2e-$(date +%s)@justup.test"
#   export TEST_PASSWORD='...'
#   ./scripts/verify-tenant-e2e.sh
#
# Optional AKS checks (namespace lifecycle, cold-start from pod events):
#   export AKS_RG=rg-justup-prod AKS_NAME=aks-justup-prod-we
set -euo pipefail

API_BASE_URL="${API_BASE_URL:?set internal API base URL (e.g. http://<ingress-fqdn>/api)}"
ACA_CURL_RESOLVE="${ACA_CURL_RESOLVE:-}"
TEST_EMAIL="${TEST_EMAIL:-e2e-$(date +%s)@justup.test}"
TEST_PASSWORD="${TEST_PASSWORD:-E2e-Verify-$(openssl rand -hex 6)}"
SCRIPT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
export CI_SYNTHETIC_EMAILS_FILE="${CI_SYNTHETIC_EMAILS_FILE:-${GITHUB_WORKSPACE:-$SCRIPT_ROOT}/.ci-synthetic-emails.txt}"
if [ -x "$SCRIPT_ROOT/infra/scripts/ci-record-synthetic-email.sh" ]; then
  "$SCRIPT_ROOT/infra/scripts/ci-record-synthetic-email.sh" "$TEST_EMAIL"
fi
HEBREW_PROMPT="${HEBREW_PROMPT:-שלום! ענה במשפט אחד בעברית מה השם שלך כעוזר בינה מלאכותית.}"
AKS_RG="${AKS_RG:-rg-justup-prod}"
AKS_NAME="${AKS_NAME:-aks-justup-prod-we}"

COOKIE_JAR=$(mktemp)
SESSION_TOKEN=""
trap 'rm -f "$COOKIE_JAR"' EXIT

log() { printf '[%s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }

aks_invoke() {
  local cmd="$1"
  az aks command invoke -g "$AKS_RG" -n "$AKS_NAME" --command "$cmd" -o json | jq -r '.logs // empty'
}

curl_common_args() {
  CURL_COMMON=(-sS --connect-timeout 30 --max-time 120)
  if [ -n "$ACA_CURL_RESOLVE" ]; then
    CURL_COMMON+=(--resolve "$ACA_CURL_RESOLVE")
  fi
}

api() {
  local method=$1 path=$2
  shift 2
  curl_common_args
  local headers=(-H 'Content-Type: application/json')
  # Production sets Secure session cookies; curl will not resend them on plain HTTP.
  if [ -n "$SESSION_TOKEN" ]; then
    headers+=(-H "Cookie: justup_session=$SESSION_TOKEN")
  fi
  curl "${CURL_COMMON[@]}" -X "$method" "${API_BASE_URL}${path}" \
    -b "$COOKIE_JAR" -c "$COOKIE_JAR" "${headers[@]}" "$@"
}

log "Signup $TEST_EMAIL"
HDR=$(mktemp)
BODY=$(mktemp)
trap 'rm -f "$COOKIE_JAR" "$HDR" "$BODY"' EXIT
curl_common_args
SIGNUP_HTTP=$(curl "${CURL_COMMON[@]}" -D "$HDR" -o "$BODY" -w '%{http_code}' -X POST "${API_BASE_URL}/v1/auth/signup" \
  -H 'Content-Type: application/json' \
  -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\",\"firstName\":\"E2E\"}" \
  -b "$COOKIE_JAR" -c "$COOKIE_JAR") || SIGNUP_HTTP="000"
SIGNUP=$(cat "$BODY")
SESSION_TOKEN=$(
  grep -i '^set-cookie:.*justup_session=' "$HDR" | head -1 | tr -d '\r' | grep -oi 'justup_session=[^;]*' | head -1 | cut -d= -f2-
)
rm -f "$HDR" "$BODY"
trap 'rm -f "$COOKIE_JAR"' EXIT
if ! echo "$SIGNUP" | jq -e '.user.id' >/dev/null 2>&1; then
  log "Signup failed HTTP ${SIGNUP_HTTP}; response body:"
  echo "$SIGNUP" | head -c 2000
  exit 1
fi
if [ -z "$SESSION_TOKEN" ]; then
  log "Signup ok but no justup_session Set-Cookie"
  exit 1
fi

ASSISTANTS=$(api GET /v1/assistants)
ASSISTANT_ID=$(echo "$ASSISTANTS" | jq -r '.assistants[0].id')
if [ -z "$ASSISTANT_ID" ] || [ "$ASSISTANT_ID" = null ]; then
  log "No assistant after signup; GET /v1/assistants:"
  echo "$ASSISTANTS" | head -c 2000
  exit 1
fi
log "Assistant $ASSISTANT_ID — waiting for tenant ready"

T0=$(date +%s)
READY_AT=
NS=
for i in $(seq 1 60); do
  TENANT_JSON=$(api GET "/v1/assistants/${ASSISTANT_ID}/tenant")
  STATUS=$(echo "$TENANT_JSON" | jq -r '.tenant.status')
  NS=$(echo "$TENANT_JSON" | jq -r '.tenant.namespace // empty')
  if [ "$STATUS" = ready ]; then
    READY_AT=$(date +%s)
    break
  fi
  if [ "$STATUS" = error ]; then
    echo "$TENANT_JSON" | jq .
    exit 1
  fi
  sleep 10
done

if [ -z "${READY_AT:-}" ]; then
  log "tenant not ready after 10 minutes"
  exit 1
fi
COLD_START=$((READY_AT - T0))
log "Tenant ready in ${COLD_START}s (namespace=${NS})"

if command -v az >/dev/null && az account show -o none 2>/dev/null; then
  log "AKS: pods in $NS"
  aks_invoke "kubectl -n $NS get pods -o wide" || true
fi

log "Chat (Hebrew)"
CHAT_T0=$(date +%s)
CHAT=$(api POST "/v1/assistants/${ASSISTANT_ID}/chat" \
  -d "{\"stream\":false,\"messages\":[{\"role\":\"user\",\"content\":\"$HEBREW_PROMPT\"}]}")
CHAT_MS=$(( ($(date +%s) - CHAT_T0) * 1000 ))
REPLY=$(echo "$CHAT" | jq -r '.reply // empty')
SOURCE=$(echo "$CHAT" | jq -r '.source // empty')

if [ -z "$REPLY" ]; then
  echo "$CHAT" | jq .
  exit 1
fi

log "Reply (${CHAT_MS}ms, source=$SOURCE):"
echo "$REPLY"

if ! echo "$REPLY" | grep -q '[א-ת]'; then
  log "::warning::reply may not be Hebrew — check model-proxy / OpenClaw config"
fi

log "Deprovision (DELETE assistant)"
api DELETE "/v1/assistants/${ASSISTANT_ID}" >/dev/null
for i in $(seq 1 30); do
  curl_common_args
  CODE=$(curl "${CURL_COMMON[@]}" -s -o /dev/null -w '%{http_code}' \
    -H "Cookie: justup_session=$SESSION_TOKEN" "${API_BASE_URL}/v1/assistants/${ASSISTANT_ID}/tenant" || true)
  if [ "$CODE" = 404 ] || [ "$CODE" = 401 ]; then
  log "Assistant gone (HTTP $CODE)"
    break
  fi
  sleep 10
done

if [ -n "$NS" ] && command -v az >/dev/null && az account show -o none 2>/dev/null; then
  log "AKS: expect namespace $NS deleted"
  for i in $(seq 1 24); do
    if ! aks_invoke "kubectl get ns $NS" 2>/dev/null | grep -q "$NS"; then
      log "Namespace $NS removed"
      exit 0
    fi
    sleep 10
  done
  log "::error::namespace $NS still present"
  exit 1
fi

log "Done. cold_start_s=$COLD_START chat_ms=$CHAT_MS"