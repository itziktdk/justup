#!/usr/bin/env bash
# Copy platform secrets from Key Vault into justup-api-secrets and refresh tenant-router INTERNAL_API_URL.
set -euo pipefail

RG="${AZURE_RG:-rg-justup-prod}"
AKS="${AKS_NAME:-aks-justup-prod-we}"
KV_NAME="${KEY_VAULT_NAME:-$(az keyvault list -g "$RG" --query "[0].name" -o tsv)}"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

bash "$SCRIPT_DIR/ensure-keyvault-app-secrets.sh"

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

kv_read_value() {
  local name="$1"
  local v
  v=$(az keyvault secret show --vault-name "$KV_NAME" -n "$name" --query value -o tsv)
  if [ -z "$v" ] || [ "$v" = "null" ]; then
    echo "::error::Empty Key Vault secret: $name"
    return 1
  fi
  echo "$v"
}

SESSION_VAL=$(kv_read_value "session-hmac-secret")
BROKER_VAL=$(kv_read_value "plugin-broker-internal-secret")

TMP=$(mktemp -d)
kubectl create secret generic justup-api-secrets \
  --namespace justup-system \
  --from-literal=session-hmac-secret="$SESSION_VAL" \
  --from-literal=plugin-broker-internal-secret="$BROKER_VAL" \
  --dry-run=client -o yaml > "$TMP/justup-api-secrets.yaml"

if [ "$K8S_MODE" = invoke ]; then
  aks_invoke "kubectl apply -f justup-api-secrets.yaml" "$TMP/justup-api-secrets.yaml"
else
  kubectl apply -f "$TMP/justup-api-secrets.yaml"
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
  echo "::warning::INTERNAL_API_URL not resolved (container app not deployed yet); tenant-router broker stays degraded until next sync"
  exit 0
fi

echo "INTERNAL_API_URL=$INTERNAL_API_URL"

PATCH_CMD="kubectl -n justup-system set env deployment/tenant-router INTERNAL_API_URL='${INTERNAL_API_URL}' && kubectl -n justup-system rollout restart deployment/tenant-router"
if [ "$K8S_MODE" = invoke ]; then
  aks_invoke "$PATCH_CMD"
else
  eval "$PATCH_CMD"
fi

echo "AKS justup-api-secrets and tenant-router INTERNAL_API_URL synced."