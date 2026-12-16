#!/usr/bin/env bash
# Push plugin-broker secret to AKS and refresh tenant-router INTERNAL_API_URL (no Key Vault data-plane reads).
set -euo pipefail

RG="${AZURE_RG:-rg-justup-prod}"
AKS="${AKS_NAME:-aks-justup-prod-we}"

if [ -n "${PLUGIN_BROKER_FILE:-}" ] && [ -f "$PLUGIN_BROKER_FILE" ]; then
  BROKER_VAL=$(<"$PLUGIN_BROKER_FILE")
elif [ -n "${PLUGIN_BROKER_INTERNAL_SECRET:-}" ]; then
  BROKER_VAL="$PLUGIN_BROKER_INTERNAL_SECRET"
else
  echo "::error::Set PLUGIN_BROKER_FILE or PLUGIN_BROKER_INTERNAL_SECRET (run rotate-plugin-broker-secret.sh first)"
  exit 1
fi

if [ -z "$BROKER_VAL" ]; then
  echo "::error::Plugin broker secret value is empty"
  exit 1
fi

echo "::add-mask::$BROKER_VAL"

PRIVATE_CLUSTER=$(az aks show -g "$RG" -n "$AKS" --query apiServerAccessProfile.enablePrivateCluster -o tsv 2>/dev/null || echo false)
K8S_MODE="local"
if [ "$PRIVATE_CLUSTER" = "true" ]; then
  K8S_MODE="invoke"
else
  az aks get-credentials -g "$RG" -n "$AKS" --overwrite-existing >/dev/null 2>&1 || true
fi

aks_invoke() {
  local cmd="$1"
  shift
  local -a file_args=()
  for f in "$@"; do [ -n "$f" ] && file_args+=(--file "$f"); done
  local result
  result=$(az aks command invoke -g "$RG" -n "$AKS" --command "$cmd" "${file_args[@]}" -o json)
  local logs exit_code
  logs=$(echo "$result" | jq -r '.logs // empty')
  exit_code=$(echo "$result" | jq -r '.exitCode // 0')
  printf '%s' "$logs"
  if [ "$exit_code" != "0" ] && [ "$exit_code" != "null" ]; then
    return "${exit_code:-1}"
  fi
}

BROKER_B64=$(printf '%s' "$BROKER_VAL" | base64 -w0 2>/dev/null || printf '%s' "$BROKER_VAL" | base64)
PATCH_JSON=$(jq -n --arg b64 "$BROKER_B64" '{data: {"plugin-broker-internal-secret": $b64}}')

TMP=$(mktemp -d)
trap 'rm -rf "$TMP"' EXIT

# Merge broker key only — do not read or replace session-hmac-secret in the cluster.
kubectl create secret generic justup-api-secrets \
  --namespace justup-system \
  --from-literal=plugin-broker-internal-secret="$BROKER_VAL" \
  --dry-run=client -o yaml >"$TMP/justup-api-secrets-broker.yaml"

printf '%s' "$PATCH_JSON" >"$TMP/broker-patch.json"

INVOKE_CMD='set -euo pipefail
if kubectl get secret justup-api-secrets -n justup-system >/dev/null 2>&1; then
  kubectl patch secret justup-api-secrets -n justup-system --type merge --patch-file broker-patch.json
else
  kubectl apply -f justup-api-secrets-broker.yaml
fi
kubectl -n justup-system rollout restart deployment/tenant-router'

if [ "$K8S_MODE" = invoke ]; then
  aks_invoke "$INVOKE_CMD" "$TMP/broker-patch.json" "$TMP/justup-api-secrets-broker.yaml"
else
  if kubectl get secret justup-api-secrets -n justup-system -o name >/dev/null 2>&1; then
    kubectl patch secret justup-api-secrets -n justup-system --type merge --patch "$PATCH_JSON"
  else
    kubectl apply -f "$TMP/justup-api-secrets-broker.yaml"
  fi
  kubectl -n justup-system rollout restart deployment/tenant-router
fi

resolve_internal_api_url() {
  if az containerapp show -n ca-justup-api -g "$RG" -o none 2>/dev/null; then
    local fqdn
    fqdn=$(az containerapp show -n ca-justup-api -g "$RG" --query properties.configuration.ingress.fqdn -o tsv)
    echo "http://${fqdn}"
    return 0
  fi
  local domain
  domain=$(az containerapp env show -n cae-justup-prod -g "$RG" --query properties.defaultDomain -o tsv 2>/dev/null || true)
  if [ -n "$domain" ] && [ "$domain" != "null" ]; then
    echo "http://ca-justup-api.internal.${domain}"
    return 0
  fi
  echo ""
}

INTERNAL_API_URL="${INTERNAL_API_URL:-$(resolve_internal_api_url)}"
if [ -z "$INTERNAL_API_URL" ]; then
  echo "::warning::INTERNAL_API_URL not resolved; tenant-router broker URL unchanged"
  exit 0
fi

echo "INTERNAL_API_URL=$INTERNAL_API_URL"

PATCH_CMD="kubectl -n justup-system set env deployment/tenant-router INTERNAL_API_URL='${INTERNAL_API_URL}' && kubectl -n justup-system rollout restart deployment/tenant-router"
if [ "$K8S_MODE" = invoke ]; then
  aks_invoke "$PATCH_CMD"
else
  eval "$PATCH_CMD"
fi

echo "AKS plugin-broker secret and tenant-router synced."