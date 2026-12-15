#!/usr/bin/env bash
set -euo pipefail

RG="${AZURE_RG:-rg-justup-prod}"
ENV_NAME="${CAE_NAME:-cae-justup-prod}"

DOMAIN=$(az containerapp env show -n "$ENV_NAME" -g "$RG" --query properties.defaultDomain -o tsv)
STATIC_IP=$(az containerapp env show -n "$ENV_NAME" -g "$RG" --query properties.staticIp -o tsv)
FQDN=$(az containerapp show -n ca-justup-api -g "$RG" --query properties.configuration.ingress.fqdn -o tsv)

echo "CAE domain=$DOMAIN staticIp=$STATIC_IP appIngress=$FQDN"

if ! az network private-dns zone show -g "$RG" -n "$DOMAIN" -o none 2>/dev/null; then
  echo "::error::Private DNS zone $DOMAIN missing in $RG"
  exit 1
fi

RECORD_IP=$(az network private-dns record-set a show -g "$RG" -z "$DOMAIN" -n '*' --query "aRecords[0].ipv4Address" -o tsv 2>/dev/null || echo "")
echo "Wildcard A *.$DOMAIN -> ${RECORD_IP:-<none>}"

if [ "$RECORD_IP" != "$STATIC_IP" ]; then
  echo "::warning::Wildcard A IP ($RECORD_IP) != CAE static IP ($STATIC_IP); redeploy may still be propagating"
fi

INTERNAL_RECORD=$(az network private-dns record-set a show -g "$RG" -z "$DOMAIN" -n '*.internal' --query "aRecords[0].ipv4Address" -o tsv 2>/dev/null || echo "")
echo "*.internal -> ${INTERNAL_RECORD:-<none>}"

echo "DNS verification done."