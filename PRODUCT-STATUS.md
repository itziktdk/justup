# JustUp product build status

Last updated: 2025-12-15 (branch `cursor/product-real-platform-3c48`)

## S1 — Real accounts and data (in progress → deploy pending)

| Item | Status |
| --- | --- |
| Email + password signup/login (argon2id, httpOnly session cookie) | Code complete |
| PostgreSQL Flexible B1ms, private VNet + DNS | Bicep module `infra/modules/postgres.bicep` |
| Schema: users, sessions, assistants, tenants, channels, messages, usage | Migration `api/migrations/001_init.sql` |
| API routes `/v1/auth/*`, assistants, messages | Code complete |
| SWA same-origin `/api` proxy for cookies | `infra/scripts/patch-swa-api-proxy.sh` + deploy workflow |
| Demo banner hidden for non-demo sessions | `web/src/App.tsx` |
| RG budget **$450/mo** | `infra/modules/budget.bicep` |

**Verify after merge/deploy:** signup on production SWA, cookie session, row in Postgres.

## S2 — Automatic assistant provisioning (scaffold)

| Item | Status |
| --- | --- |
| AKS Bicep (system + D8as_v6 Kata pool) | `infra/modules/aks.bicep`, `deployAks=false` default |
| Kata preview registration doc | `docs/AKS-KATA-SETUP.md` |
| Provisioner service | `services/provisioner/` stub |
| G1 manifests / model-proxy | Reference in `docs/g1-reference/` (not wired) |

## S3 — Live in-app chat (partial)

| Item | Status |
| --- | --- |
| Persist messages to Postgres for logged-in users | Done (load + save) |
| Route chat through OpenClaw tenant gateway | Pending (S2) |
| Streaming replies from tenant | Pending |

## S4 — Telegram

Not started.

## S5 — Production Playwright E2E

Spec added: `web/e2e/product-prod.spec.ts` (runs when `PRODUCT_E2E=1`). **Not passing until S2–S3.**

## URLs

- SWA: `https://gray-sky-0a12e4203.4.azurestaticapps.net`
- APIM: `https://apim-justup-prod.azure-api.net/api/v1`

## Owner actions (if deploy fails)

```bash
# Kata pod sandboxing (subscription preview) before deployAks=true
az feature register --namespace Microsoft.ContainerService --name KataVmIsolation
az provider register --namespace Microsoft.ContainerService

# RG budget at subscription scope (if CI identity lacks Cost Management)
az deployment sub create \
  --location westeurope \
  --template-file infra/modules/budget-subscription.bicep \
  # (use documented command in docs/PRODUCTION.md when added)
```