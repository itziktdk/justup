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

API_BASE_URL="${API_BASE_URL:?set internal API base URL (e.g. http://<cae-static-ip>/api)}"
ACA_INGRESS_HOST="${ACA_INGRESS_HOST:-}"
TEST_EMAIL="${TEST_EMAIL:-e2e-$(date +%s)@justup.test}"
TEST_PASSWORD="${TEST_PASSWORD:-E2e-Verify-$(openssl rand -hex 6)}"
HEBREW_PROMPT="${HEBREW_PROMPT:-שלום! ענה במשפט אחד בעברית מה השם שלך כעוזר בינה מלאכותית.}"
AKS_RG="${AKS_RG:-rg-justup-prod}"
AKS_NAME="${AKS_NAME:-aks-justup-prod-we}"

COOKIE_JAR=$(mktemp)
trap 'rm -f "$COOKIE_JAR"' EXIT

log() { printf '[%s] %s\n' "$(date -u +%H:%M:%S)" "$*"; }

aks_invoke() {
  local cmd="$1"
  az aks command invoke -g "$AKS_RG" -n "$AKS_NAME" --command "$cmd" -o json | jq -r '.logs // empty'
}

api() {
  local method=$1 path=$2
  shift 2
  local headers=(-H 'Content-Type: application/json')
  if [ -n "$ACA_INGRESS_HOST" ]; then
    headers+=(-H "Host: $ACA_INGRESS_HOST")
  fi
  curl -sS --connect-timeout 30 --max-time 120 -X "$method" "${API_BASE_URL}${path}" \
    -b "$COOKIE_JAR" -c "$COOKIE_JAR" "${headers[@]}" "$@"
}

log "Signup $TEST_EMAIL"
SIGNUP=$(api POST /v1/auth/signup -d "{\"email\":\"$TEST_EMAIL\",\"password\":\"$TEST_PASSWORD\",\"firstName\":\"E2E\"}") || true
if ! echo "$SIGNUP" | jq -e '.user.id' >/dev/null 2>&1; then
  log "Signup failed; response body:"
  echo "$SIGNUP" | head -c 2000
  exit 1
fi

ASSISTANT_ID=$(api GET /v1/assistants | jq -r '.assistants[0].id')
[ -n "$ASSISTANT_ID" ] && [ "$ASSISTANT_ID" != null ]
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
  CODE=$(curl -s -o /dev/null -w '%{http_code}' -b "$COOKIE_JAR" "${API_BASE_URL}/v1/assistants/${ASSISTANT_ID}/tenant" || true)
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