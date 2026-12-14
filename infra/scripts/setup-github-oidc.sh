#!/usr/bin/env bash
# One-time: add GitHub OIDC federated credentials for the immutable subject format.
# Requires: az login with Application Administrator (or owner of the app registration).
set -euo pipefail

APP_CLIENT_ID="${AZURE_CLIENT_ID:?Set AZURE_CLIENT_ID to the GitHub Actions app/client id}"

APP_OBJECT_ID=$(az ad app show --id "$APP_CLIENT_ID" --query id -o tsv)

for FILE in infra/entra/github-main-federated.json infra/entra/github-production-federated.json; do
  NAME=$(jq -r .name "$FILE")
  if az ad app federated-credential show --id "$APP_OBJECT_ID" --federated-credential-id "$NAME" &>/dev/null; then
    echo "Exists: $NAME"
  else
    az ad app federated-credential create --id "$APP_OBJECT_ID" --parameters "@${FILE}"
    echo "Created: $NAME"
  fi
done

echo "OIDC subjects for legacy format (repo:itziktdk/justup:...) should remain configured in Entra."