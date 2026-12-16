#!/usr/bin/env bash
# Run scripts/verify-tenant-e2e.sh from a private AKS command-invoke pod (VNet → internal ACA API).
set -euo pipefail

RG="${AZURE_RG:-rg-justup-prod}"
AKS="${AKS_NAME:-aks-justup-prod-we}"
APP="${ACA_APP_NAME:-ca-justup-api}"
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
VERIFY="${ROOT}/scripts/verify-tenant-e2e.sh"

if [ ! -f "$VERIFY" ]; then
  echo "::error::Missing $VERIFY (merge S2/S3 tenant E2E PR first)"
  exit 1
fi

FQDN=$(az containerapp show -g "$RG" -n "$APP" --query properties.configuration.ingress.fqdn -o tsv)
if [ -z "$FQDN" ]; then
  echo "::error::Container app $APP ingress FQDN not found"
  exit 1
fi
CAE_NAME="${CAE_NAME:-cae-justup-prod}"
STATIC_IP=$(az containerapp env show -g "$RG" -n "$CAE_NAME" --query properties.staticIp -o tsv)
if [ -z "$STATIC_IP" ]; then
  echo "::error::CAE $CAE_NAME staticIp not found"
  exit 1
fi
# AKS command-invoke pods resolve the CAE env via private DNS; routing still needs Host like APIM.
API_BASE_URL="http://${STATIC_IP}/api"
ACA_INGRESS_HOST="$FQDN"
echo "Internal API base: $API_BASE_URL (Host: $ACA_INGRESS_HOST)"

TEST_EMAIL="ci-tenant-$(date +%s)@justup.test"
TEST_PASSWORD="${TEST_PASSWORD:-Ci-Tenant-$(openssl rand -hex 8)}"

REMOTE_CMD=$(cat <<EOF
set -euo pipefail
export PATH="/usr/local/bin:\$PATH"
if ! command -v jq >/dev/null 2>&1; then
  curl -fsSL -o /usr/local/bin/jq https://github.com/jqlang/jq/releases/download/jq-1.7.1/jq-linux-amd64
  chmod +x /usr/local/bin/jq
fi
export API_BASE_URL='$API_BASE_URL'
export ACA_INGRESS_HOST='$ACA_INGRESS_HOST'
export TEST_EMAIL='$TEST_EMAIL'
export TEST_PASSWORD='$TEST_PASSWORD'
export AKS_RG='$RG'
export AKS_NAME='$AKS'
chmod +x ./verify-tenant-e2e.sh
bash ./verify-tenant-e2e.sh
EOF
)

result=$(az aks command invoke -g "$RG" -n "$AKS" \
  --command "$REMOTE_CMD" \
  --file "$VERIFY" \
  -o json)

logs=$(echo "$result" | jq -r '.logs // empty')
exit_code=$(echo "$result" | jq -r '.exitCode // 1')
printf '%s\n' "$logs"
if [ "$exit_code" != "0" ] && [ "$exit_code" != "null" ]; then
  echo "::error::verify-tenant-e2e failed (exit $exit_code)"
  exit "${exit_code:-1}"
fi
echo "verify-tenant-e2e passed."