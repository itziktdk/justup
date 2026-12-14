# JustUp.ai Production (Azure)

## Architecture
- **Public entry:** Azure API Management (`Developer`, External VNet) in `rg-justup-prod` / `westeurope`
- **API:** Azure Container Apps (internal ingress, consumption) + ACR Basic
- **AI:** Azure OpenAI `gpt-4.1-mini` (typically `swedencentral`) via private endpoint; also exposed through APIM AI policies (`azure-openai-token-limit`, `azure-openai-emit-token-metric`, managed identity)
- **Governance:** API Center (Free), OpenAPI in `openapi/`
- **Secrets:** Key Vault (RBAC, private endpoint) — managed identities only
- **Observability:** Log Analytics (1 GB/day cap) + Application Insights

APIM **Developer** has no SLA (~$50/mo). Upgrade path: **StandardV2** or **Premium** for production SLA and multi-region.

## Endpoints
After deploy, see workflow summary and `PHASE1-STATUS.md`:
- Gateway: `https://apim-justup-prod.azure-api.net` (actual URL from deployment output)
- REST: `{gateway}/api/v1/health`, `/api/v1/version`, `/api/v1/chat`
- UI: Azure Static Web Apps hostname (see deploy output) or GitHub Pages landing

## Auth (Phase 1–2)
- APIM: subscription key required on API calls
- Web UI: build-time `VITE_APIM_*` for integration tests; production should move to Entra External ID (placeholder session in UI until wired)

## CI/CD
`.github/workflows/deploy.yml` — OIDC to Azure, Bicep what-if on PRs, deploy on `main` with `environment: production`.

## Tenant runtime
Not in this release. API is designed so APIM can later front per-tenant AKS/OpenClaw backends.