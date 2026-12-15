#!/usr/bin/env bash
set -euo pipefail

# Registers JustUp APIs in API Center (post-bicep). Requires Azure CLI + `apic` extension.
RG="${AZURE_RG:-rg-justup-prod}"
SERVICE="${APIC_SERVICE:-apic-justup-prod}"
WORKSPACE="${APIC_WORKSPACE:-default}"
GATEWAY_URL="${APIM_GATEWAY_URL:-$(az apim show -n apim-justup-prod -g "$RG" --query gatewayUrl -o tsv 2>/dev/null || true)}"

az extension add --name apic 2>/dev/null || true

register_api() {
  local api_id="$1"
  local title="$2"
  local spec_file="$3"

  az apic api create \
    --service-name "$SERVICE" \
    --resource-group "$RG" \
    --workspace-id "$WORKSPACE" \
    --api-id "$api_id" \
    --title "$title" \
    --kind rest 2>/dev/null || true

  az apic api version create \
    --service-name "$SERVICE" \
    --resource-group "$RG" \
    --workspace-id "$WORKSPACE" \
    --api-id "$api_id" \
    --version-id 1.0.0 \
    --title "v1" \
    --lifecycle-stage production 2>/dev/null || true

  if [[ -f "$spec_file" ]]; then
    az apic api definition import specification \
      --service-name "$SERVICE" \
      --resource-group "$RG" \
      --workspace-id "$WORKSPACE" \
      --api-id "$api_id" \
      --version-id 1.0.0 \
      --definition-id openapi \
      --specification-file "$spec_file" \
      --specification-format openapi 2>/dev/null || echo "Import $api_id skipped (CLI/extension)"
  fi
}

register_api "justup-api" "JustUp API" "openapi/justup-api.json"
register_api "justup-openai" "JustUp AI Gateway (Azure OpenAI)" "openapi/openai-proxy.json"

if [[ -n "$GATEWAY_URL" ]]; then
  az apic environment create \
    --service-name "$SERVICE" \
    --resource-group "$RG" \
    --workspace-id "$WORKSPACE" \
    --environment-id production \
    --title production \
    --kind development \
    --server "type=ApiManagement,resourceId=/subscriptions/$(az account show --query id -o tsv)/resourceGroups/$RG/providers/Microsoft.ApiManagement/service/apim-justup-prod,managementUrl=$GATEWAY_URL" \
    2>/dev/null || az apic environment create \
    --service-name "$SERVICE" \
    --resource-group "$RG" \
    --workspace-id "$WORKSPACE" \
    --environment-id production \
    --title production \
    --kind development 2>/dev/null || true

  for pair in "justup-api:api" "justup-openai:openai"; do
    api_id="${pair%%:*}"
    path="${pair##*:}"
    az apic api deployment create \
      --service-name "$SERVICE" \
      --resource-group "$RG" \
      --workspace-id "$WORKSPACE" \
      --api-id "$api_id" \
      --deployment-id production \
      --title production \
      --environment-id production \
      --definition-id openapi \
      --version-id 1.0.0 \
      --server "type=ApiManagement,resourceId=/subscriptions/$(az account show --query id -o tsv)/resourceGroups/$RG/providers/Microsoft.ApiManagement/service/apim-justup-prod,deploymentUrl=${GATEWAY_URL}/${path}" \
      2>/dev/null || echo "Deployment $api_id skipped"
  done
fi

echo "API Center registration complete (service=$SERVICE workspace=$WORKSPACE)"