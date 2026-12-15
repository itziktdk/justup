#!/usr/bin/env bash
# Remove legacy external CAE and orphan private DNS zones from earlier cutover attempts (rg-justup-prod only).
set -euo pipefail

RG="${AZURE_RG:-rg-justup-prod}"
LEGACY_ENV="cae-justup-prod-ext"

if az containerapp env show -n "$LEGACY_ENV" -g "$RG" -o none 2>/dev/null; then
  APPS=$(az containerapp list -g "$RG" --query "[?contains(properties.environmentId, '$LEGACY_ENV')].name" -o tsv 2>/dev/null || true)
  for APP in $APPS; do
    echo "Deleting legacy app $APP on $LEGACY_ENV"
    az containerapp delete -n "$APP" -g "$RG" -y || true
    sleep 20
  done
  echo "Deleting legacy environment $LEGACY_ENV"
  az containerapp env delete -n "$LEGACY_ENV" -g "$RG" -y || true
else
  echo "No legacy environment $LEGACY_ENV"
fi

CURRENT_DOMAIN=""
if az containerapp env show -n cae-justup-prod -g "$RG" -o none 2>/dev/null; then
  CURRENT_DOMAIN=$(az containerapp env show -n cae-justup-prod -g "$RG" --query properties.defaultDomain -o tsv)
fi

echo "Active CAE default domain: ${CURRENT_DOMAIN:-unknown}"

mapfile -t ZONES < <(az network private-dns zone list -g "$RG" --query "[?contains(name, 'azurecontainerapps.io')].name" -o tsv 2>/dev/null || true)
for ZONE in "${ZONES[@]}"; do
  if [[ -n "$CURRENT_DOMAIN" && "$ZONE" == "$CURRENT_DOMAIN" ]]; then
    echo "Keeping private DNS zone $ZONE (active CAE)"
    continue
  fi
  echo "Deleting orphan private DNS zone $ZONE"
  az network private-dns zone delete -g "$RG" -n "$ZONE" -y --no-wait || true
done

echo "Legacy CAE/DNS cleanup done."