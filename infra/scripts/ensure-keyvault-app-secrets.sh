#!/usr/bin/env bash
# Ensure app Key Vault secrets exist via ARM (management plane — works when KV data plane is private).
set -euo pipefail

RG="${AZURE_RG:-rg-justup-prod}"
KV_NAME="${KEY_VAULT_NAME:-$(az keyvault list -g "$RG" --query "[0].name" -o tsv)}"
SUB="${AZURE_SUBSCRIPTION_ID:-$(az account show --query id -o tsv)}"

if [ -z "$KV_NAME" ] || [ "$KV_NAME" = "null" ]; then
  echo "::error::No Key Vault in $RG"
  exit 1
fi

kv_arm_base() {
  echo "https://management.azure.com/subscriptions/${SUB}/resourceGroups/${RG}/providers/Microsoft.KeyVault/vaults/${KV_NAME}/secrets"
}

secret_exists_arm() {
  local name="$1"
  local code
  code=$(az rest --method get --url "$(kv_arm_base)/${name}?api-version=2023-07-01" --query id -o tsv 2>/dev/null || echo "")
  [ -n "$code" ]
}

put_secret_arm() {
  local name="$1"
  local value="$2"
  local body
  body=$(jq -n --arg v "$value" '{properties: {value: $v}}')
  az rest --method put \
    --url "$(kv_arm_base)/${name}?api-version=2023-07-01" \
    --body "$body" \
    -o none
  echo "::add-mask::$value"
  echo "Ensured KV secret: $name"
}

rand_hex() {
  openssl rand -hex 32
}

rand_broker() {
  openssl rand -base64 48 | tr -d '\n/+=' | head -c 64
}

echo "Key Vault ensure: $KV_NAME"

DEPLOY_SP_OID=""
if [ -n "${AZURE_CLIENT_ID:-}" ]; then
  DEPLOY_SP_OID=$(az ad sp show --id "$AZURE_CLIENT_ID" --query id -o tsv 2>/dev/null || true)
fi
if [ -n "$DEPLOY_SP_OID" ]; then
  KV_ID=$(az keyvault show -g "$RG" -n "$KV_NAME" --query id -o tsv)
  az role assignment create --assignee-object-id "$DEPLOY_SP_OID" --assignee-principal-type ServicePrincipal \
    --role "Key Vault Secrets Officer" --scope "$KV_ID" 2>/dev/null || true
fi

# OAuth placeholders (only if missing — never overwrite Entra/Google values).
for placeholder in google-oauth-client-id google-oauth-client-secret; do
  if ! secret_exists_arm "$placeholder"; then
    put_secret_arm "$placeholder" "OWNER_MUST_REPLACE"
  else
    echo "KV secret exists (skip): $placeholder"
  fi
done

# Microsoft OAuth: create placeholders only when absent (owner may have set real values).
for placeholder in ms-oauth-client-id ms-oauth-client-secret; do
  if ! secret_exists_arm "$placeholder"; then
    put_secret_arm "$placeholder" "OWNER_MUST_REPLACE"
  else
    echo "KV secret exists (skip): $placeholder"
  fi
done

if ! secret_exists_arm "plugin-broker-internal-secret"; then
  put_secret_arm "plugin-broker-internal-secret" "$(rand_broker)"
else
  echo "KV secret exists (skip): plugin-broker-internal-secret"
fi

if ! secret_exists_arm "plugin-token-enc-key"; then
  put_secret_arm "plugin-token-enc-key" "$(rand_hex)"
else
  echo "KV secret exists (skip): plugin-token-enc-key"
fi

echo "Key Vault ensure complete."