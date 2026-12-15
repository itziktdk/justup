# Phase 1 Status

> **Hardening rollout in progress** on `main` (internal ACA + APIM-only access, API Center, budget, SWA without APIM key). Previous green baseline: workflow run [#31](https://github.com/itziktdk/justup/actions/runs/49429829057), commit `f69ee10`.

## Endpoints

| Role | URL |
|------|-----|
| **APIM gateway** | `https://apim-justup-prod.azure-api.net` |
| **API base** | `https://apim-justup-prod.azure-api.net/api/v1` |
| **Static Web UI** | `https://gray-sky-0a12e4203.4.azurestaticapps.net` |

### API paths (via APIM)

| Client | Auth |
|--------|------|
| Static Web UI | `justup-web` product — no subscription key (CORS + rate limits) |
| CI / server | `justup-product` + `Ocp-Apim-Subscription-Key` |

| Method | Path | Backend (after policy rewrite) |
|--------|------|--------------------------------|
| GET | `/api/v1/health` | Container App `/v1/health` |
| GET | `/api/v1/version` | Container App `/v1/version` |
| POST | `/api/v1/chat` | Container App `/v1/chat` → Azure OpenAI (managed identity) |
| POST | `/openai/deployments/{deployment}/chat/completions` | Azure OpenAI (APIM MI) |

### Container App ingress

Internal only (`cae-justup-prod`); reachable from APIM via private DNS. Public curl to the app FQDN must fail (verified in CI smoke).

## Smoke tests (run #31, via APIM)

| Check | Result |
|-------|--------|
| `GET /api/v1/health` | **200** — `{"status":"ok","service":"justup-api",...}` |
| `GET /api/v1/version` | **200** — `api: 1.0.0`, OpenAI configured |
| `POST /api/v1/chat` (Hebrew) | **200** — Hebrew reply + `usage` tokens (e.g. 42 total on probe) |

Example chat probe reply: *"JustUp היא פלטפורמה לניהול ושיפור תהליכי עבודה ושיתוף פעולה בארגונים."*

## Phase 2 web UI

- Built in CI with `VITE_APIM_BASE_URL` only (no APIM key in the JS bundle).
- Deployed to **SWA** `swa-justup-prod` → `https://gray-sky-0a12e4203.4.azurestaticapps.net`.

## Production resources (`rg-justup-prod`, westeurope)

| Resource | Name / notes |
|----------|----------------|
| APIM | `apim-justup-prod` (Developer, External VNet) |
| Container App | `ca-justup-api` on internal `cae-justup-prod` |
| ACR | `crjustupprod` (Premium — PE + retention block downgrade) |
| API Center | `apic-justup-prod` (Free) |
| Static Web App | `swa-justup-prod` |
| OpenAI | From Bicep module (chat via `gpt-4.1-mini` deployment) |
| Observability | Log Analytics + Application Insights |

## CI / OIDC

- GitHub environment: **production** — OIDC subject `repo:itziktdk@35420009/justup@1320097036:environment:production` (plus legacy `repo:itziktdk/justup:...` subjects).
- Pipeline: [Deploy JustUp Production](https://github.com/itziktdk/justup/actions/workflows/deploy.yml).

## Post-hardening verification (update when deploy completes)

| Check | Expected |
|-------|----------|
| APIM smoke (health, version w/ `GITHUB_SHA`, Hebrew chat) | 200 |
| Direct ACA `https://<ingress>/v1/health` from GitHub runner | Not 200 |
| Legacy `cae-justup-prod-ext` | Deleted after smoke |
| Budget `budget-justup-prod` | $150/mo alerts or documented RBAC command |

## Blockers / permissions

If budget deploy fails, subscription **Owner** or **Cost Management Contributor** runs:

```bash
az deployment group create -g rg-justup-prod --template-file infra/main.bicep \
  --parameters infra/main.bicepparam deployContainerApp=false deployApim=false deployBudget=true budgetStartDate=2025-12-01T00:00:00Z
```

## Fixes in this rollout

- **Run #30**: Health via APIM **200** after removing ACA ingress IP filter (APIM SNAT).
- **Run #31**: Hono routes registered **before** `root.route()` so `/v1/version` and `/v1/chat` are reachable; full smoke + SWA deploy green.