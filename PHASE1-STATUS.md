# Phase 1 Status

> Updated automatically after production smoke tests pass on `main`.

## Endpoints
- **APIM gateway:** _(pending deploy — see latest `Deploy JustUp Production` workflow)_
- **API base:** `{gateway}/api/v1`
- **Static Web UI:** _(pending — `swa-justup-prod` hostname from deployment)_

## Smoke tests
| Check | Result |
|-------|--------|
| `GET /api/v1/health` | blocked (CI OIDC) |
| `GET /api/v1/version` | blocked (CI OIDC) |
| `POST /api/v1/chat` (Hebrew) | blocked (CI OIDC) |

## Blocker (2026-12-14)
GitHub Actions OIDC login failed: federated identity subject mismatch (`repo:itziktdk@35420009/justup@1320097036:...` vs Entra `repo:itziktdk/justup:...`). Run `infra/scripts/setup-github-oidc.sh` (see `docs/PRODUCTION.md`) and re-run workflow [Deploy JustUp Production](https://github.com/itziktdk/justup/actions/workflows/deploy.yml).

## Notes
Deployment runs via GitHub Actions OIDC into `rg-justup-prod` (westeurope). APIM Developer provisioning may take 30–60 minutes on first run.