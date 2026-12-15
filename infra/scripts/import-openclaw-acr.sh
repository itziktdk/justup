#!/usr/bin/env bash
# Mirror the pinned OpenClaw image into prod ACR for Kata tenants (no ghcr.io pull from nodes).
set -euo pipefail
ACR="${ACR_NAME:-crjustupprod}"
RG="${AZURE_RG:-rg-justup-prod}"
TAG="${OPENCLAW_TAG:-2026.12.10}"
SOURCE="ghcr.io/openclaw/openclaw:${TAG}"
DEST="openclaw:${TAG}"

az acr import -g "$RG" -n "$ACR" --source "$SOURCE" --image "$DEST" --force
echo "Imported $SOURCE -> ${ACR}.azurecr.io/${DEST}"