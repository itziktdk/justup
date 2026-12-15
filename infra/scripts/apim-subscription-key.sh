#!/usr/bin/env bash
# Fetch or rotate APIM subscription primary key via ARM (no az apim subscription extension).
set -euo pipefail

RG="${AZURE_RG:-rg-justup-prod}"
SERVICE_NAME="${APIM_SERVICE_NAME:-apim-justup-prod}"
SID="${APIM_SUBSCRIPTION_SID:-justup-prod-sub}"
SUB_ID="${AZURE_SUBSCRIPTION_ID:?AZURE_SUBSCRIPTION_ID required}"

BASE="https://management.azure.com/subscriptions/${SUB_ID}/resourceGroups/${RG}/providers/Microsoft.ApiManagement/service/${SERVICE_NAME}/subscriptions/${SID}"

regenerate_primary() {
  az rest --method post \
    --url "${BASE}/regeneratePrimaryKey?api-version=2022-08-01" \
    >/dev/null
}

primary_key() {
  az rest --method post \
    --url "${BASE}/listSecrets?api-version=2022-08-01" \
    --query primaryKey -o tsv
}

ACTION="${1:-show}"
case "$ACTION" in
  regenerate)
    regenerate_primary
    primary_key
    ;;
  show)
    primary_key
    ;;
  *)
    echo "usage: $0 [show|regenerate]" >&2
    exit 1
    ;;
esac