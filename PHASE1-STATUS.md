# Phase 1 Status

> Updated automatically after production smoke tests pass on `main`.

## Endpoints
- **APIM gateway:** _(pending deploy — see latest `Deploy JustUp Production` workflow)_
- **API base:** `{gateway}/api/v1`
- **Static Web UI:** _(pending — `swa-justup-prod` hostname from deployment)_

## Smoke tests
| Check | Result |
|-------|--------|
| `GET /api/v1/health` | pending |
| `GET /api/v1/version` | pending |
| `POST /api/v1/chat` (Hebrew) | pending |

## Notes
Deployment runs via GitHub Actions OIDC into `rg-justup-prod` (westeurope). APIM Developer provisioning may take 30–60 minutes on first run.