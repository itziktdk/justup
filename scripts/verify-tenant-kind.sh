#!/usr/bin/env bash
# Local smoke (no Kata): kind/k3d + runc stand-in image, validates generated tenant manifests apply.
set -euo pipefail

REPO_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
ASSISTANT_ID="${ASSISTANT_ID:-00000000-0000-4000-8000-000000000001}"
OPENCLAW_IMAGE="${OPENCLAW_IMAGE:-nginx:alpine}"

kubectl get nodes >/dev/null 2>&1 || { echo "no cluster — create with: kind create cluster" >&2; exit 1; }

kubectl apply -f "$REPO_ROOT/services/k8s/system/namespace.yaml"
kubectl label namespace justup-system justup/role=control-plane --overwrite

cd "$REPO_ROOT"
MODEL_PROXY_URL="http://model-proxy.justup-system.svc.cluster.local:8080" \
ASSISTANT_ID="$ASSISTANT_ID" \
OPENCLAW_IMAGE="$OPENCLAW_IMAGE" \
node scripts/render-tenant-manifest.mjs | kubectl apply -f -

NS=$(node --input-type=module -e "import { tenantNamespace } from './services/provisioner/provisioner-lib.mjs'; console.log(tenantNamespace(process.argv[1]))" "$ASSISTANT_ID")
echo "Applied tenant in $NS (image=$OPENCLAW_IMAGE — Kata runtimeClass needs AKS tenantkata pool)"
kubectl -n "$NS" get deploy,netpol