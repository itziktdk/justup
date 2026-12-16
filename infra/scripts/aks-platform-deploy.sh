#!/usr/bin/env bash
# Deploy JustUp control-plane workloads to AKS (model-proxy WI, tenant-router ILB, provisioner).
set -euo pipefail
RG="${AZURE_RG:-rg-justup-prod}"
AKS="${AKS_NAME:-aks-justup-prod-we}"
ACR="${ACR_NAME:-crjustupprod}"
SUBSCRIPTION_ID="${AZURE_SUBSCRIPTION_ID:?}"
TENANT_ID="${AZURE_TENANT_ID:?}"
LOCATION="${LOCATION:-westeurope}"
IDENTITY_NAME="id-justup-model-proxy"
K8S_DIR="$(cd "$(dirname "$0")/../.." && pwd)/services/k8s/system"
SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"

bash "$SCRIPT_DIR/ensure-aks-ready.sh"

PRIVATE_CLUSTER=$(az aks show -g "$RG" -n "$AKS" --query apiServerAccessProfile.enablePrivateCluster -o tsv 2>/dev/null || echo false)
K8S_MODE="local"
if [ "$PRIVATE_CLUSTER" = "true" ]; then
  echo "Private AKS API server — kubectl via az aks command invoke"
  K8S_MODE="invoke"
else
  echo "AKS credentials for $AKS"
  az aks get-credentials -g "$RG" -n "$AKS" --overwrite-existing
fi

aks_invoke() {
  local cmd="$1"
  shift
  local -a file_args=()
  for f in "$@"; do
    [ -n "$f" ] && file_args+=(--file "$f")
  done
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

k8s_apply_bundle() {
  local dir="$1"
  if [ "$K8S_MODE" = invoke ]; then
    local -a files=()
    local names=""
    for f in "$dir"/*.yaml; do
      files+=("$f")
      names="$names $(basename "$f")"
    done
    names="${names# }"
    local cmd="kubectl apply"
    for n in $names; do
      cmd="$cmd -f $n"
    done
    aks_invoke "$cmd" "${files[@]}"
  else
    kubectl apply -f "$dir"
  fi
}

k8s_tenant_router_ip() {
  local cmd="kubectl -n justup-system get svc tenant-router -o jsonpath='{.status.loadBalancer.ingress[0].ip}'"
  if [ "$K8S_MODE" = invoke ]; then
    aks_invoke "$cmd" | tr -d '[:space:]'
  else
    kubectl -n justup-system get svc tenant-router -o jsonpath='{.status.loadBalancer.ingress[0].ip}' 2>/dev/null || true
  fi
}

echo "Deploy identity Key Vault Secrets User (provisioner bootstrap)"
KV_NAME=$(az keyvault list -g "$RG" --query "[0].name" -o tsv)
if [ -n "$KV_NAME" ] && [ -n "${AZURE_CLIENT_ID:-}" ]; then
  KV_ID=$(az keyvault show -g "$RG" -n "$KV_NAME" --query id -o tsv)
  DEPLOY_SP_OID=$(az ad sp show --id "$AZURE_CLIENT_ID" --query id -o tsv)
  az role assignment create --assignee-object-id "$DEPLOY_SP_OID" --assignee-principal-type ServicePrincipal \
    --role "Key Vault Secrets User" --scope "$KV_ID" 2>/dev/null || echo "KV Secrets User already assigned for deploy SP"
  sleep 25
fi

bash "$SCRIPT_DIR/ensure-keyvault-app-secrets.sh"

echo "Kubelet AcrPull on $ACR"
ACR_ID=$(az acr show -g "$RG" -n "$ACR" --query id -o tsv)
KUBELET=$(az aks show -g "$RG" -n "$AKS" --query identityProfile.kubeletidentity.objectId -o tsv)
az role assignment create --assignee-object-id "$KUBELET" --assignee-principal-type ServicePrincipal \
  --role AcrPull --scope "$ACR_ID" 2>/dev/null || echo "AcrPull already assigned"

echo "AKS cluster identity Network Contributor on VNet (internal LoadBalancer)"
VNET_NAME=$(az network vnet list -g "$RG" --query "[?contains(name,'vnet-justup')].name | [0]" -o tsv)
if [ -n "$VNET_NAME" ]; then
  VNET_ID=$(az network vnet show -g "$RG" -n "$VNET_NAME" --query id -o tsv)
  CLUSTER_OID=$(az aks show -g "$RG" -n "$AKS" --query identity.principalId -o tsv)
  az role assignment create --assignee-object-id "$CLUSTER_OID" --assignee-principal-type ServicePrincipal \
    --role "Network Contributor" --scope "$VNET_ID" 2>/dev/null || echo "Network Contributor already assigned"
  sleep 20
fi

if ! az identity show -g "$RG" -n "$IDENTITY_NAME" -o none 2>/dev/null; then
  az identity create -g "$RG" -n "$IDENTITY_NAME" -l "$LOCATION" -o none
fi
MP_CLIENT_ID=$(az identity show -g "$RG" -n "$IDENTITY_NAME" --query clientId -o tsv)
MP_PRINCIPAL=$(az identity show -g "$RG" -n "$IDENTITY_NAME" --query principalId -o tsv)
AOAI_NAME=$(az cognitiveservices account list -g "$RG" --query "[?kind=='OpenAI'].name | [0]" -o tsv)
AOAI_ID=$(az cognitiveservices account show -g "$RG" -n "$AOAI_NAME" --query id -o tsv)
AOAI_EP=$(az cognitiveservices account show -g "$RG" -n "$AOAI_NAME" --query properties.endpoint -o tsv)
az role assignment create --assignee-object-id "$MP_PRINCIPAL" --assignee-principal-type ServicePrincipal \
  --role "Cognitive Services User" --scope "$AOAI_ID" 2>/dev/null || true

OIDC_ISSUER=$(az aks show -g "$RG" -n "$AKS" --query oidcIssuerProfile.issuerUrl -o tsv)
FED_NAME="justup-model-proxy-fed"
if ! az identity federated-credential show -g "$RG" --identity-name "$IDENTITY_NAME" -n "$FED_NAME" -o none 2>/dev/null; then
  az identity federated-credential create -g "$RG" --identity-name "$IDENTITY_NAME" -n "$FED_NAME" \
    --issuer "$OIDC_ISSUER" \
    --subject "system:serviceaccount:justup-system:model-proxy" \
    --audience api://AzureADTokenExchange
fi

PG_HOST=$(az postgres flexible-server list -g "$RG" --query "[0].fullyQualifiedDomainName" -o tsv)
if [ -n "${POSTGRES_ADMIN_PASSWORD:-}" ]; then
  PG_PASS="$POSTGRES_ADMIN_PASSWORD"
else
  DEPLOY_NAME="${DATA_AKS_DEPLOY_NAME:-justup-data-aks-${GITHUB_RUN_NUMBER:-}}"
  PG_PASS=$(az deployment group show -g "$RG" -n "$DEPLOY_NAME" \
    --query "properties.outputs.postgresAdminPassword.value" -o tsv)
fi
if [ -z "$PG_PASS" ] || [ "$PG_PASS" = "null" ]; then
  echo "::error::Could not resolve Postgres admin password (set POSTGRES_ADMIN_PASSWORD or DATA_AKS_DEPLOY_NAME)"
  exit 1
fi

ACR_LOGIN=$(az acr show -n "$ACR" -g "$RG" --query loginServer -o tsv)

TMP=$(mktemp -d)
cp "$K8S_DIR/namespace.yaml" "$TMP/00-namespace.yaml"
kubectl create secret generic justup-postgres \
  --namespace justup-system \
  --from-literal=host="$PG_HOST" \
  --from-literal=user=justupadmin \
  --from-literal=password="$PG_PASS" \
  --dry-run=client -o yaml > "$TMP/01-justup-postgres-secret.yaml"

OPENCLAW_IMAGE="${OPENCLAW_IMAGE:-$ACR_LOGIN/openclaw:2026.12.10}"
ACA_SUBNET_CIDR="${ACA_SUBNET_CIDR:-10.0.2.0/23}"
KEY_VAULT_NAME="${KEY_VAULT_NAME:-kv-justup-prod}"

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
echo "Using INTERNAL_API_URL=${INTERNAL_API_URL:-<unset>}"

BROKER_FILE="$(mktemp)"
chmod 600 "$BROKER_FILE"
bash "$SCRIPT_DIR/rotate-plugin-broker-secret.sh" "$BROKER_FILE"
PLUGIN_BROKER_FILE="$BROKER_FILE" bash "$SCRIPT_DIR/sync-aks-api-secrets.sh"
rm -f "$BROKER_FILE"

for f in model-proxy.yaml tenant-router.yaml provisioner.yaml; do
  sed -e "s|__ACR__|$ACR_LOGIN|g" \
      -e "s|__AOAI_ENDPOINT__|$AOAI_EP|g" \
      -e "s|__AZURE_TENANT_ID__|$TENANT_ID|g" \
      -e "s|__MODEL_PROXY_CLIENT_ID__|$MP_CLIENT_ID|g" \
      -e "s|__OPENCLAW_IMAGE__|$OPENCLAW_IMAGE|g" \
      -e "s|__ACA_SUBNET_CIDR__|$ACA_SUBNET_CIDR|g" \
      -e "s|__KEY_VAULT_NAME__|$KEY_VAULT_NAME|g" \
      -e "s|__INTERNAL_API_URL__|$INTERNAL_API_URL|g" \
      "$K8S_DIR/$f" > "$TMP/$f"
done

echo "Recreate tenant-router Service (internal LB subnet annotation)"
if [ "$K8S_MODE" = invoke ]; then
  aks_invoke "kubectl -n justup-system delete svc tenant-router --ignore-not-found=true" || true
else
  kubectl -n justup-system delete svc tenant-router --ignore-not-found=true || true
fi

k8s_apply_bundle "$TMP"

echo "Rollout restart provisioner (pick up rebuilt :latest image)"
if [ "$K8S_MODE" = invoke ]; then
  aks_invoke "kubectl -n justup-system rollout restart deployment/provisioner" || true
else
  kubectl -n justup-system rollout restart deployment/provisioner || true
fi

echo "Waiting for tenant-router internal IP..."
WAIT_ROUNDS=60
WAIT_SLEEP=15
if [ "$K8S_MODE" = invoke ]; then
  WAIT_ROUNDS=36
  WAIT_SLEEP=25
fi
for i in $(seq 1 "$WAIT_ROUNDS"); do
  IP=$(k8s_tenant_router_ip)
  if [ -n "$IP" ]; then
    echo "TENANT_ROUTER_URL=http://${IP}:8080"
    echo "tenant_router_ip=$IP" >> "${GITHUB_OUTPUT:-/dev/null}"
    exit 0
  fi
  if [ "$((i % 6))" -eq 0 ]; then
    echo "Still waiting for ILB (round $i/$WAIT_ROUNDS)..."
    if [ "$K8S_MODE" = invoke ]; then
      aks_invoke "kubectl -n justup-system get pods,svc -l app=tenant-router -o wide" || true
    else
      kubectl -n justup-system get pods,svc -l app=tenant-router -o wide || true
    fi
  fi
  sleep "$WAIT_SLEEP"
done
echo "::error::tenant-router ILB IP not assigned"
if [ "$K8S_MODE" = invoke ]; then
  aks_invoke "kubectl -n justup-system describe svc tenant-router" || true
  aks_invoke "kubectl -n justup-system get pods -o wide" || true
  aks_invoke "kubectl -n justup-system get events --sort-by=.lastTimestamp | tail -20" || true
else
  kubectl -n justup-system describe svc tenant-router
  kubectl -n justup-system get pods -o wide
fi
exit 1