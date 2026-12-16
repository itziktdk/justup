#!/usr/bin/env bash
# Start AKS if stopped (command invoke and platform deploy require PowerState=Running).
set -euo pipefail

RG="${AZURE_RG:-rg-justup-prod}"
AKS="${AKS_NAME:-aks-justup-prod-we}"

POWER=$(az aks show -g "$RG" -n "$AKS" --query powerState.code -o tsv 2>/dev/null || echo "Missing")
echo "AKS $AKS powerState: $POWER"

case "$POWER" in
  Running)
    echo "AKS already Running."
    ;;
  Stopped)
    echo "Starting AKS cluster $AKS ..."
    az aks start -g "$RG" -n "$AKS"
    for i in $(seq 1 60); do
      POWER=$(az aks show -g "$RG" -n "$AKS" --query powerState.code -o tsv)
      echo "  powerState=$POWER (${i}/60)"
      [ "$POWER" = "Running" ] && break
      sleep 15
    done
    if [ "$POWER" != "Running" ]; then
      echo "::error::AKS $AKS not Running after start (powerState=$POWER)"
      exit 1
    fi
    ;;
  Starting)
    echo "AKS is Starting; waiting for Running ..."
    for i in $(seq 1 60); do
      POWER=$(az aks show -g "$RG" -n "$AKS" --query powerState.code -o tsv)
      echo "  powerState=$POWER (${i}/60)"
      [ "$POWER" = "Running" ] && break
      sleep 15
    done
    if [ "$POWER" != "Running" ]; then
      echo "::error::AKS $AKS stuck in $POWER"
      exit 1
    fi
    ;;
  *)
    echo "::warning::Unexpected AKS powerState '$POWER' for $AKS (continuing)"
    ;;
esac