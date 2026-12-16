# JustUp product build status

Last updated: 2025-12-15 (unblocking deploy concurrency)

## S1 — Real accounts and data

| Item | Status |
| --- | --- |
| Signup/login (argon2id, httpOnly cookies) | Shipped |
| PostgreSQL B1ms private VNet | Bicep + CI `deploy-data-aks` |
| SWA `/api` → APIM proxy | Shipped |
| Prod verification | APIM static IP + ingress Host; SWA Functions proxy for /api POST |

## S2 — Automatic assistant provisioning

| Item | Status |
| --- | --- |
| AKS `aks-justup-prod-we`, Kata pool `tenantkata` | **Deployed** run #47 (`KataMshvVmIsolation`, system `D2as_v6`) |
| Kubelet → `crjustupprod` AcrPull | `infra/scripts/aks-platform-deploy.sh` |
| model-proxy (WI → Azure OpenAI) | `services/model-proxy` + k8s manifest |
| tenant-router internal LB | `services/tenant-router` |
| Provisioner (Postgres → Kata manifests) | `services/provisioner` |

## S3 — Live in-app chat

| Item | Status |
| --- | --- |
| API `POST /v1/assistants/:id/chat` → tenant OpenClaw HTTP | Shipped (stream SSE optional) |
| Message persistence | Shipped |
| Web uses tenant chat when logged in | Shipped |

## S4 — Telegram

| Item | Status |
| --- | --- |
| `PUT /v1/assistants/:id/channels/telegram` (encrypted token) | Shipped |
| Web channels UI saves real tokens | Shipped |
| Provisioner sync → OpenClaw `channels.telegram` + egress 443 | PR `cursor/s4-telegram-e2e-82d0` |
| Live BotFather round-trip in CI | Mock/demo token; owner: `scripts/telegram-roundtrip.sh` + `docs/TELEGRAM-OWNER-TEST.md` |

## S5 — Production E2E

| Item | Status |
| --- | --- |
| Playwright full flow | `web/e2e/product-prod.spec.ts` |
| CI after deploy | `product-e2e` job, artifacts `product-e2e-screenshots` |
| Manual screenshots | `/opt/cursor/artifacts/e2e-*.png` when run locally |

## URLs

- SWA: https://gray-sky-0a12e4203.4.azurestaticapps.net
- APIM: https://apim-justup-prod.azure-api.net/api/v1

## AKS notes

- No `KataVmIsolation` feature registration required (same as `aks-justup-g1`).
- ACR name: **crjustupprod** (not `acrjustupprod`).
- Tenant VM SKU recorded in deploy log when fallback used.