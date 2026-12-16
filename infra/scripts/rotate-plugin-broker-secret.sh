#!/usr/bin/env bash
# Generate a new plugin-broker-internal-secret and write it to Key Vault via ARM (no data-plane read).
set -euo pipefail

RG="${AZURE_RG:-rg-justup-prod}"
KV_NAME="${KEY_VAULT_NAME:-$(az keyvault list -g "$RG" --query "[0].name" -o tsv)}"
SUB="${AZURE_SUBSCRIPTION_ID:-$(az account show --query id -o tsv)}"
OUT_FILE="${1:-}"

if [ -z "$KV_NAME" ] || [ "$KV_NAME" = "null" ]; then
  echo "::error::No Key Vault in $RG"
  exit 1
fi

rand_broker() {
  openssl rand -base64 48 | tr -d '\n/+=' | head -c 64
}

BROKER_VAL="$(rand_broker)"
echo "::add-mask::$BROKER_VAL"

body=$(jq -n --arg v "$BROKER_VAL" '{properties: {value: $v}}')
az rest --method put \
  --url "https://management.azure.com/subscriptions/${SUB}/resourceGroups/${RG}/providers/Microsoft.KeyVault/vaults/${KV_NAME}/secrets/plugin-broker-internal-secret?api-version=2023-07-01" \
  --body "$body" \
  -o none

if [ -n "$OUT_FILE" ]; then
  umask 077
  printf '%s' "$BROKER_VAL" >"$OUT_FILE"
  chmod 600 "$OUT_FILE"
fi

echo "Rotated Key Vault secret plugin-broker-internal-secret (ARM put)."