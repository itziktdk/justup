# Tenant provisioner (S2)

Watches PostgreSQL `tenants` rows in `provisioning` and applies OpenClaw manifests on AKS (Kata).

Planned runtime: Container Apps Job or a small deployment in AKS with **Workload Identity**.

Inputs:

- `docs/g1-reference/tenant-a1.yaml`
- `docs/g1-reference/gen-v3.sh`

Outputs:

- Namespace / labels per assistant
- PVC + optional Blob backup private endpoint
- NetworkPolicy blocking API server from tenant pods
- Model traffic via in-cluster model-proxy