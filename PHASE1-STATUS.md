# Phase 1 Status

> Updated after production smoke tests passed on `main` (workflow run [#31](https://github.com/itziktdk/justup/actions/runs/49429829057), commit `f69ee10`).

## Endpoints

| Role | URL |
|------|-----|
| **APIM gateway** | `https://apim-justup-prod.azure-api.net` |
| **API base** | `https://apim-justup-prod.azure-api.net/api/v1` |
| **Static Web UI** | `https://gray-sky-0a12e4203.4.azurestaticapps.net` |

### API paths (via APIM, subscription key required)

| Method | Path | Backend (after policy rewrite) |
|--------|------|--------------------------------|
| GET | `/api/v1/health` | Container App `/v1/health` |
| GET | `/api/v1/version` | Container App `/v1/version` |
| POST | `/api/v1/chat` | Container App `/v1/chat` → Azure OpenAI (managed identity) |
| POST | `/openai/deployments/{deployment}/chat/completions` | Azure OpenAI (APIM MI) |

### Direct Container App ingress (public; prefer APIM for clients)

`https://ca-justup-api.mangograss-e530836a.westeurope.azurecontainerapps.io`

## Smoke tests (run #31, via APIM)

| Check | Result |
|-------|--------|
| `GET /api/v1/health` | **200** — `{"status":"ok","service":"justup-api",...}` |
| `GET /api/v1/version` | **200** — `api: 1.0.0`, OpenAI configured |
| `POST /api/v1/chat` (Hebrew) | **200** — Hebrew reply + `usage` tokens (e.g. 42 total on probe) |

Example chat probe reply: *"JustUp היא פלטפורמה לניהול ושיפור תהליכי עבודה ושיתוף פעולה בארגונים."*

## Phase 2 web UI

- Built in CI with `VITE_APIM_BASE_URL` and baked APIM subscription key (from `justup-prod-sub`; not stored in repo).
- Deployed to **SWA** `swa-justup-prod` → `https://gray-sky-0a12e4203.4.azurestaticapps.net`.

## Production resources (`rg-justup-prod`, westeurope)

| Resource | Name / notes |
|----------|----------------|
| APIM | `apim-justup-prod` (Developer, External VNet) |
| Container App | `ca-justup-api` on `cae-justup-prod-ext` |
| ACR | `crjustupprod` (Premium) |
| Static Web App | `swa-justup-prod` |
| OpenAI | From Bicep module (chat via `gpt-4.1-mini` deployment) |
| Observability | Log Analytics + Application Insights |

## CI / OIDC

- GitHub environment: **production** — OIDC subject `repo:itziktdk@35420009/justup@1320097036:environment:production` (plus legacy `repo:itziktdk/justup:...` subjects).
- Pipeline: [Deploy JustUp Production](https://github.com/itziktdk/justup/actions/workflows/deploy.yml).

## Known follow-ups (non-blocking)

1. **API Center** — `Microsoft.ApiCenter` not registered; `deployApiCenter=false` in CI.
2. **Budget alert** — `deployBudget=false` in CI.
3. **Orphan CAE** — legacy internal env `cae-justup-prod` may still exist (cost cleanup).
4. **ACA exposure** — ingress FQDN is public; APIM subscription is the primary API gate for clients.
5. **Build stamp** — `/api/v1/version` may show `build: local` until the image build passes `GITHUB_SHA` consistently in CI (cosmetic).

## Fixes in this rollout

- **Run #30**: Health via APIM **200** after removing ACA ingress IP filter (APIM SNAT).
- **Run #31**: Hono routes registered **before** `root.route()` so `/v1/version` and `/v1/chat` are reachable; full smoke + SWA deploy green.