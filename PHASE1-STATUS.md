# Phase 1 Status

> Production hardened and green on `main` (workflow run [#38](https://github.com/itziktdk/justup/actions/runs/49450503378), commit `051001f`).

## Endpoints

| Role | URL |
|------|-----|
| **APIM gateway** | `https://apim-justup-prod.azure-api.net` |
| **API base** | `https://apim-justup-prod.azure-api.net/api/v1` |
| **Static Web UI** | `https://gray-sky-0a12e4203.4.azurestaticapps.net` |

### API paths (via APIM)

| Client | Auth |
|--------|------|
| Static Web UI | `justup-web` product — no subscription key (CORS + IP rate/quota) |
| CI / server | `justup-product` + `Ocp-Apim-Subscription-Key` |

| Method | Path |
|--------|------|
| GET | `/api/v1/health` |
| GET | `/api/v1/version` |
| POST | `/api/v1/chat` |
| POST | `/openai/deployments/{deployment}/chat/completions` |

### Container App ingress (not public)

- **CAE:** internal-only `cae-justup-prod` (static IP `10.0.2.240`, domain `orangeriver-a82537cd.westeurope.azurecontainerapps.io`)
- **App FQDN (VNet / private DNS):** `ca-justup-api.orangeriver-a82537cd.westeurope.azurecontainerapps.io`
- **APIM backend:** `http://10.0.2.240` with `Host: ca-justup-api.orangeriver-…`
- Public DNS resolution of the app FQDN fails from the internet (CI verified).

## Smoke tests (run #38, via APIM)

| Check | Result |
|-------|--------|
| `GET /api/v1/health` (subscription key) | **200** |
| `GET /api/v1/version` | **200** — `build: "051001f"` (matches `GITHUB_SHA`) |
| `GET /api/v1/health` (SWA Origin, no key) | **200** |
| `POST /api/v1/chat` (Hebrew) | **200** — reply + `usage` |
| Direct `https://<app-fqdn>/v1/health` from GitHub runner | **Not reachable** (DNS/curl failure) |

## Phase 2 web UI

- Built with `VITE_APIM_BASE_URL` only — **no APIM key** in the JS bundle.
- APIM `justup-prod-sub` primary key **rotated** after deploy-web in CI.

## Production resources (`rg-justup-prod`, westeurope)

| Resource | SKU / notes | ~USD/mo (indicative) |
|----------|-------------|---------------------|
| APIM | Developer, External VNet | ~50 |
| ACA | Consumption, internal CAE + 0.5 vCPU / 1Gi app | ~15–40 (usage) |
| ACR | **Premium** (PE + retention block Basic downgrade) | ~50 |
| Azure OpenAI | `gpt-4.1-mini` pay-per-token | variable |
| Static Web App | Free | 0 |
| Log Analytics + App Insights | 1 GB/day cap | ~5–25 |
| API Center | **Free** | 0 |
| Key Vault, VNet, DNS | standard | ~5–15 |
| **Rough total** | | **~$125–180** before OpenAI usage |

## Deletions (run #38 cleanup)

| Resource | Status |
|----------|--------|
| `cae-justup-prod-ext` | **Deleted** |
| Private DNS `orangeriver-…azurecontainerapps.io` | **Kept** (active CAE) |
| `privatelink.westeurope.azurecontainerapps.io` | Delete **blocked** (VNet link remains); manual cleanup optional |

## CI / OIDC

- GitHub environment: **production**
- Pipeline: [Deploy JustUp Production](https://github.com/itziktdk/justup/actions/workflows/deploy.yml)

## Remaining blockers

1. **Budget** — deploy identity lacks subscription Cost Management rights. Owner runs:

```bash
az deployment group create -g rg-justup-prod --template-file infra/main.bicep \
  --parameters infra/main.bicepparam deployContainerApp=false deployApim=false deployBudget=true budgetStartDate=2025-12-01T00:00:00Z
```

2. **API Center catalog** — Bicep service/workspace deployed (`apic-justup-prod`, Free SKU). `az apic` import/deploy steps partially skipped; may need manual portal or updated `apic` CLI for OpenAPI import + APIM-linked deployments.

3. **ACR Basic** — not available while private endpoint + retention policy remain on Premium registry.

## Hardening highlights (this rollout)

- Internal CAE + private DNS; app **external ingress** on internal env (VNet/APIM only).
- APIM products: `justup-web` (CORS/rate limits) vs `justup-product` (key required).
- `GITHUB_SHA` on `/api/v1/version`; legacy external CAE removed after smoke.