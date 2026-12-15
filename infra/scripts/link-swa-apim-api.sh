#!/usr/bin/env bash
# Add justup-api to the APIM product created when SWA links to APIM (Standard plan).
set -euo pipefail

RG="${AZURE_RG:-rg-justup-prod}"
SWA_NAME="${SWA_NAME:-swa-justup-prod}"
APIM="${APIM_SERVICE_NAME:-apim-justup-prod}"
API_ID="${APIM_API_ID:-justup-api}"

HOST=$(az staticwebapp show -n "$SWA_NAME" -g "$RG" --query defaultHostname -o tsv)
PRODUCT="${HOST%%.*}"
echo "SWA host=$HOST APIM linked product id=$PRODUCT"

for attempt in $(seq 1 18); do
  if az apim product show -g "$RG" --service-name "$APIM" --product-id "$PRODUCT" &>/dev/null; then
    echo "Linked product exists (attempt $attempt)"
    break
  fi
  echo "Waiting for SWA linked APIM product (attempt $attempt/18)..."
  sleep 10
done

if ! az apim product show -g "$RG" --service-name "$APIM" --product-id "$PRODUCT" &>/dev/null; then
  echo "::error::APIM product $PRODUCT not found; ensure SWA Standard linkedBackends to APIM deployed"
  exit 1
fi

if az apim product api list -g "$RG" --service-name "$APIM" --product-id "$PRODUCT" --query "[?name=='$API_ID']" -o tsv 2>/dev/null | grep -q .; then
  echo "API $API_ID already in product $PRODUCT"
  exit 0
fi

az apim product api add -g "$RG" --service-name "$APIM" --product-id "$PRODUCT" --api-id "$API_ID"
echo "Added $API_ID to linked product $PRODUCT"