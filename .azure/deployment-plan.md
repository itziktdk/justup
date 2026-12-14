# JustUp.ai Production Deployment Plan

## Scope
Deploy Phase 1 API + Azure platform into `rg-justup-prod` (westeurope), then Phase 2 web UI.

## Architecture
- **VNet** (westeurope): APIM, Container Apps Environment (internal), private endpoints
- **APIM Developer** (External VNet): public gateway `/api/v1/*`, AI gateway for Azure OpenAI
- **Container Apps** (consumption, internal ingress): JustUp API
- **Azure OpenAI** (gpt-4.1-mini, GlobalStandard): swedencentral if westeurope unavailable; private endpoint + DNS
- **ACR Basic**, **Key Vault** (RBAC, PE), **Log Analytics** (1 GB/day cap), **Application Insights**
- **API Center** (Free): register OpenAPI
- **Budget**: $150/month on RG with email alerts

## Auth & secrets
- Managed identities only; no secrets in repo
- GitHub Actions OIDC → Contributor on RG

## CI/CD
- PR: `bicep build` + `what-if`
- `main` / `production` environment: deploy, build image, configure APIM, smoke tests

## Cost guardrails
No AKS, App Gateway, Front Door, Premium APIM. Document Developer → StandardV2 upgrade path in `docs/PRODUCTION.md`.

## Status
- [x] Plan written
- [ ] Phase 1 live
- [ ] Phase 2 UI live