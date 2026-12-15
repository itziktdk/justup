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

echo "AKS credentials for $AKS"
az aks get-credentials -g "$RG" -n "$AKS" --overwrite-existing

echo "Deploy identity Key Vault Secrets User (provisioner bootstrap)"
KV_NAME=$(az keyvault list -g "$RG" --query "[0].name" -o tsv)
if [ -n "$KV_NAME" ] && [ -n "${AZURE_CLIENT_ID:-}" ]; then
  KV_ID=$(az keyvault show -g "$RG" -n "$KV_NAME" --query id -o tsv)
  DEPLOY_SP_OID=$(az ad sp show --id "$AZURE_CLIENT_ID" --query id -o tsv)
  az role assignment create --assignee-object-id "$DEPLOY_SP_OID" --assignee-principal-type ServicePrincipal \
    --role "Key Vault Secrets User" --scope "$KV_ID" 2>/dev/null || echo "KV Secrets User already assigned for deploy SP"
  sleep 25
fi

echo "Kubelet AcrPull on $ACR"
ACR_ID=$(az acr show -g "$RG" -n "$ACR" --query id -o tsv)
KUBELET=$(az aks show -g "$RG" -n "$AKS" --query identityProfile.kubeletidentity.objectId -o tsv)
az role assignment create --assignee-object-id "$KUBELET" --assignee-principal-type ServicePrincipal \
  --role AcrPull --scope "$ACR_ID" 2>/dev/null || echo "AcrPull already assigned"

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

kubectl apply -f "$K8S_DIR/namespace.yaml"
kubectl -n justup-system create secret generic justup-postgres \
  --from-literal=host="$PG_HOST" \
  --from-literal=user=justupadmin \
  --from-literal=password="$PG_PASS" \
  --dry-run=client -o yaml | kubectl apply -f -

TMP=$(mktemp -d)
for f in model-proxy.yaml tenant-router.yaml provisioner.yaml; do
  sed -e "s|__ACR__|$ACR_LOGIN|g" \
      -e "s|__AOAI_ENDPOINT__|$AOAI_EP|g" \
      -e "s|__AZURE_TENANT_ID__|$TENANT_ID|g" \
      -e "s|__MODEL_PROXY_CLIENT_ID__|$MP_CLIENT_ID|g" \
      "$K8S_DIR/$f" > "$TMP/$f"
done
kubectl apply -f "$TMP"

echo "Waiting for tenant-router internal IP..."
for i in $(seq 1 60); do
  IP=$(kubectl -n justup-system get svc tenant-router -o jsonpath='{.status.loadBalancer.ingress[0].ip}' 2>/dev/null || true)
  if [ -n "$IP" ]; then
    echo "TENANT_ROUTER_URL=http://${IP}:8080"
    echo "tenant_router_ip=$IP" >> "${GITHUB_OUTPUT:-/dev/null}"
    exit 0
  fi
  sleep 10
done
echo "::error::tenant-router ILB IP not assigned"
kubectl -n justup-system get svc tenant-router -o yaml
exit 1