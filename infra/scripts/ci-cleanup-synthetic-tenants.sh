#!/usr/bin/env bash
# Queue deprovision for synthetic CI tenants and wait for AKS namespaces + Postgres users to clear.
# Requires: az login, GATEWAY (APIM URL), and broker secret (env or AKS justup-api-secrets).
set -euo pipefail

RG="${AZURE_RG:-rg-justup-prod}"
AKS="${AKS_NAME:-aks-justup-prod-we}"
EMAILS_FILE="${CI_SYNTHETIC_EMAILS_FILE:-${GITHUB_WORKSPACE:-.}/.ci-synthetic-emails.txt}"
GATEWAY="${GATEWAY:-${APIM_GATEWAY_URL:-}}"
WAIT_LOOPS="${CI_CLEANUP_WAIT_LOOPS:-90}"
WAIT_SLEEP="${CI_CLEANUP_WAIT_SLEEP:-20}"

if [ ! -f "$EMAILS_FILE" ] || [ ! -s "$EMAILS_FILE" ]; then
  echo "No synthetic emails recorded ($EMAILS_FILE); skip cleanup."
  exit 0
fi

mapfile -t EMAILS < <(sort -u "$EMAILS_FILE" | sed '/^[[:space:]]*$/d')
if [ "${#EMAILS[@]}" -eq 0 ]; then
  echo "Email file empty after dedupe; skip cleanup."
  exit 0
fi

echo "Cleanup synthetic tenants: ${#EMAILS[@]} email(s)"

resolve_apim_key() {
  if [ -n "${APIM_SUBSCRIPTION_KEY:-}" ]; then
    echo "$APIM_SUBSCRIPTION_KEY"
    return 0
  fi
  local sub
  sub="${AZURE_SUBSCRIPTION_ID:-$(az account show --query id -o tsv)}"
  az rest --method post \
    --url "https://management.azure.com/subscriptions/${sub}/resourceGroups/${RG}/providers/Microsoft.ApiManagement/service/apim-justup-prod/subscriptions/justup-prod-sub/listSecrets?api-version=2022-08-01" \
    --query primaryKey -o tsv
}

resolve_broker_secret() {
  if [ -n "${PLUGIN_BROKER_INTERNAL_SECRET:-}" ]; then
    echo "$PLUGIN_BROKER_INTERNAL_SECRET"
    return 0
  fi
  local cmd='kubectl get secret justup-api-secrets -n justup-system -o jsonpath="{.data.plugin-broker-internal-secret}" 2>/dev/null | base64 -d'
  local raw
  raw=$(az aks command invoke -g "$RG" -n "$AKS" --command "$cmd" -o json)
  local secret
  secret=$(echo "$raw" | jq -r '.logs // empty' | tr -d '\n\r')
  if [ -z "$secret" ]; then
    echo "::error::Could not read plugin broker secret from AKS (set PLUGIN_BROKER_INTERNAL_SECRET)"
    exit 1
  fi
  echo "$secret"
}

if [ -z "$GATEWAY" ]; then
  echo "::error::GATEWAY or APIM_GATEWAY_URL required for synthetic tenant cleanup"
  exit 1
fi
GATEWAY="${GATEWAY%/}"

KEY="$(resolve_apim_key)"
BROKER="$(resolve_broker_secret)"
echo "::add-mask::$KEY"
echo "::add-mask::$BROKER"

PAYLOAD=$(jq -n --argjson emails "$(printf '%s\n' "${EMAILS[@]}" | jq -R . | jq -s .)" '{emails: $emails}')

purge_api() {
  local extra="${1:-}"
  local body
  if [ -n "$extra" ]; then
    body=$(echo "$PAYLOAD" | jq --argjson x "$extra" '. + $x')
  else
    body="$PAYLOAD"
  fi
  curl -sS --connect-timeout 20 --max-time 120 \
    -X POST "${GATEWAY}/api/v1/internal/ci/purge-synthetic-users" \
    -H "Ocp-Apim-Subscription-Key: $KEY" \
    -H "X-JustUp-Broker-Secret: $BROKER" \
    -H "Content-Type: application/json" \
    -d "$body"
}

RESP=$(purge_api)
echo "$RESP" | jq -e '.ok == true' >/dev/null || {
  echo "::error::purge-synthetic-users failed"
  echo "$RESP"
  exit 1
}

mapfile -t NAMESPACES < <(echo "$RESP" | jq -r '.results[]?.assistants[]?.namespace // empty' | sed '/^$/d' | sort -u)
if [ "${#NAMESPACES[@]}" -gt 0 ]; then
  echo "Waiting for ${#NAMESPACES[@]} tenant namespace(s) to be removed ..."
  for i in $(seq 1 "$WAIT_LOOPS"); do
    if [ "$((i % 15))" -eq 0 ]; then
      purge_api >/dev/null || true
    fi
    all_gone=true
    for ns in "${NAMESPACES[@]}"; do
      if ! [[ "$ns" =~ ^t-[a-f0-9]{12}$ ]]; then
        echo "::error::refusing to check invalid namespace $ns"
        exit 1
      fi
      cmd="kubectl get ns $ns --ignore-not-found=true -o name"
      out=$(az aks command invoke -g "$RG" -n "$AKS" --command "$cmd" -o json | jq -r '.logs // empty')
      if echo "$out" | grep -q "namespace/$ns"; then
        all_gone=false
        break
      fi
    done
    if [ "$all_gone" = true ]; then
      echo "All recorded namespaces removed after ${i} check(s)."
      break
    fi
    echo "Namespaces still present (check $i/$WAIT_LOOPS); sleeping ${WAIT_SLEEP}s ..."
    sleep "$WAIT_SLEEP"
  done
  for ns in "${NAMESPACES[@]}"; do
    out=$(az aks command invoke -g "$RG" -n "$AKS" --command "kubectl get ns $ns --ignore-not-found=true -o name" -o json | jq -r '.logs // empty')
    if echo "$out" | grep -q "namespace/$ns"; then
      echo "::warning::namespace $ns still present after wait (provisioner may need more time)"
    fi
  done
fi

FINALIZE_BODY=$(echo "$PAYLOAD" | jq '. + {finalizeUsers: true}')
FIN_RESP=$(curl -sS --connect-timeout 20 --max-time 120 \
  -X POST "${GATEWAY}/api/v1/internal/ci/purge-synthetic-users" \
  -H "Ocp-Apim-Subscription-Key: $KEY" \
  -H "X-JustUp-Broker-Secret: $BROKER" \
  -H "Content-Type: application/json" \
  -d "$FINALIZE_BODY")
echo "$FIN_RESP" | jq .
echo "$FIN_RESP" | jq -e '.ok == true' >/dev/null || {
  echo "::warning::finalize synthetic users returned non-ok (assistants may still be deprovisioning)"
}

echo "Synthetic tenant cleanup finished."