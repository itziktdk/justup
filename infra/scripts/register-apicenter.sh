#!/usr/bin/env bash
set -euo pipefail

# Registers JustUp OpenAPI in API Center (post-bicep). Requires Azure CLI logged in.
RG="${AZURE_RG:-rg-justup-prod}"
SERVICE="${APIC_SERVICE:-apic-justup-prod}"
WORKSPACE="${APIC_WORKSPACE:-default}"
SPEC_FILE="${1:-openapi/justup-api.json}"

az extension add --name apic 2>/dev/null || true

az apic api create \
  --service-name "$SERVICE" \
  --resource-group "$RG" \
  --workspace-id "$WORKSPACE" \
  --api-id justup-api \
  --title "JustUp API" \
  --kind rest 2>/dev/null || true

az apic api version create \
  --service-name "$SERVICE" \
  --resource-group "$RG" \
  --workspace-id "$WORKSPACE" \
  --api-id justup-api \
  --version-id 1.0.0 \
  --title "v1" \
  --lifecycle-stage production 2>/dev/null || true

az apic api definition import specification \
  --service-name "$SERVICE" \
  --resource-group "$RG" \
  --workspace-id "$WORKSPACE" \
  --api-id justup-api \
  --version-id 1.0.0 \
  --definition-id openapi \
  --specification-file "$SPEC_FILE" \
  --specification-format openapi 2>/dev/null || echo "API Center import skipped (extension/API may need manual step)"