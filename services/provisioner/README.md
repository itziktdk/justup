# Tenant provisioner (S2)

## Telegram channel sync (S4)

`telegram-channel.mjs` merges OpenClaw `channels.telegram` (with `tokenFile`) into each ready tenant when `channels.updated_at > tenants.channels_synced_at`. Tokens come from Postgres config (`botTokenEnc` + `SESSION_SECRET`, or Key Vault secret name).

Requires egress policy `allow-dns-https-out` (TCP 443 + DNS) so tenant pods reach `api.telegram.org`.

Watches PostgreSQL `tenants` rows in `provisioning` and applies OpenClaw manifests on AKS (Kata).

Planned runtime: Container Apps Job or a small deployment in AKS with **Workload Identity**.

Inputs:

- `docs/g1-reference/tenant-a1.yaml`
- `docs/g1-reference/gen-v3.sh`

Outputs:

- Namespace / labels per assistant
- Kata OpenClaw Deployment (emptyDir home, startup/readiness probes on `/startupz`)
- NetworkPolicy: default deny, DNS egress, egress to `model-proxy` in `justup-system`, ingress from control plane + ACA subnet
- Marks tenant `ready` only after OpenClaw gateway `/startupz` is healthy
- Deprovision: API `DELETE /v1/assistants/:id` → tenant `deleting` → namespace removed → assistant row deleted

Verification:

- Prod: `scripts/verify-tenant-e2e.sh` (internal `API_BASE_URL`, optional `az aks command invoke`)
- Local: `scripts/verify-tenant-kind.sh` after `kind create cluster`
- Mirror OpenClaw into ACR: `infra/scripts/import-openclaw-acr.sh`