#!/usr/bin/env bash
# Start Azure Postgres Flexible Server if stopped (what-if / deploy need server metadata).
set -euo pipefail

RG="${AZURE_RG:-rg-justup-prod}"
SERVER="${POSTGRES_SERVER_NAME:-psql-justup-prod-we}"

STATE=$(az postgres flexible-server show -g "$RG" -n "$SERVER" --query state -o tsv 2>/dev/null || echo "Missing")
echo "Postgres $SERVER state: $STATE"

case "$STATE" in
  Ready)
    echo "Postgres already Ready."
    ;;
  Stopped)
    echo "Starting Postgres flexible server $SERVER ..."
    az postgres flexible-server start -g "$RG" -n "$SERVER"
    echo "Waiting for Ready ..."
    for i in $(seq 1 36); do
      STATE=$(az postgres flexible-server show -g "$RG" -n "$SERVER" --query state -o tsv)
      echo "  state=$STATE (${i}/36)"
      [ "$STATE" = "Ready" ] && break
      sleep 10
    done
    if [ "$STATE" != "Ready" ]; then
      echo "::error::Postgres $SERVER not Ready after start (state=$STATE)"
      exit 1
    fi
    ;;
  *)
    echo "::warning::Unexpected Postgres state '$STATE' for $SERVER (continuing)"
    ;;
esac