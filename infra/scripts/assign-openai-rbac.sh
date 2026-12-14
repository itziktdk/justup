#!/usr/bin/env bash
set -euo pipefail

RG="${AZURE_RG:?}"
AOAI_NAME="${AOAI_NAME:-aoai-justup-prod}"

AOAI_ID="$(az cognitiveservices account show -g "$RG" -n "$AOAI_NAME" --query id -o tsv)"

assign_role() {
  local role_name="$1"
  local object_id="$2"
  if [ -z "$object_id" ] || [ "$object_id" = "null" ]; then
    echo "Skip RBAC ($role_name): empty principal"
    return 0
  fi
  if az role assignment list --assignee "$object_id" --scope "$AOAI_ID" --role "$role_name" --query "[0].id" -o tsv 2>/dev/null | grep -q .; then
    echo "RBAC already set: $role_name for $object_id"
    return 0
  fi
  az role assignment create \
  --role "$role_name" \
  --assignee-object-id "$object_id" \
  --assignee-principal-type ServicePrincipal \
  --scope "$AOAI_ID"
  echo "Assigned $role_name to $object_id"
}

case "${1:-}" in
  api)
    OID="$(az containerapp show -g "$RG" -n ca-justup-api --query identity.principalId -o tsv)"
    assign_role "Cognitive Services User" "$OID"
    ;;
  apim)
    OID="$(az apim show -g "$RG" -n apim-justup-prod --query identity.principalId -o tsv)"
    assign_role "Cognitive Services User" "$OID"
    ;;
  *)
    echo "usage: $0 api|apim" >&2
    exit 1
    ;;
esac