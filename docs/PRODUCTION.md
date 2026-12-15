# JustUp.ai Production (Azure)

## Architecture
- **Public entry:** Azure API Management (`Developer`, External VNet) in `rg-justup-prod` / `westeurope`
- **API compute:** Azure Container Apps on an **internal-only** CAE (`cae-justup-prod`, no public env endpoint) in `snet-cae`. The app uses **external ingress** on that environment so it is published on the internal load balancer (reachable from the VNet/APIM, not from the public internet). Private DNS (wildcard A → CAE static IP) resolves `<app>.<cae-domain>` inside the VNet.
- **Clients:** Browsers hit APIM product `justup-web` (SWA origin CORS, IP rate/quota limits, no subscription key). CI and server integrations use product `justup-product` with `justup-prod-sub` subscription key (OpenAI + API).
- **ACR:** **Premium** (~$50/mo) — required here because the registry has private endpoint connections and retention policy enabled (SKU cannot downgrade to Basic without removing those). Public pull still works for ACA managed identity; admin disabled.
- **AI:** Azure OpenAI `gpt-4.1-mini` (typically `swedencentral`) via private endpoint; APIM OpenAI path uses managed identity and token-limit policies.
- **Governance:** API Center (**Free** SKU) — APIs `justup-api` + `justup-openai`, OpenAPI definitions, `production` environment linked to APIM.
- **Secrets:** Key Vault (RBAC, private endpoint) — managed identities only.
- **Observability:** Log Analytics (1 GB/day cap) + Application Insights.
- **Cost guardrail:** Resource group budget **$150/month** with email alerts at 80%/100% actual and 90% forecast (requires Cost Management permissions on deploy identity; see `PHASE1-STATUS.md` if deploy is skipped).

APIM **Developer** has no SLA (~$50/mo). Upgrade path: **StandardV2** or **Premium** for production SLA.

## Endpoints
See `PHASE1-STATUS.md` for live URLs and last smoke run.
- Gateway: `https://apim-justup-prod.azure-api.net`
- REST: `{gateway}/api/v1/health`, `/api/v1/version`, `/api/v1/chat`
- UI: Azure Static Web Apps (`swa-justup-prod`)

Direct Container App FQDN must **not** be reachable from the public internet.

## Auth
- **Web (SWA):** APIM `justup-web` product — no key; CORS allowlist for SWA hostname.
- **Automation / OpenAI gateway:** APIM `justup-product` + `Ocp-Apim-Subscription-Key` (`justup-prod-sub`). Keys are not embedded in the static UI bundle; rotate after any historic bake.

## CI/CD
`.github/workflows/deploy.yml` — OIDC, split deploy (bootstrap → build → internal ACA → APIM → smoke → legacy cleanup → web), Hebrew chat smoke via APIM.

### OIDC subject
```bash
export AZURE_CLIENT_ID=<GitHub variable>
bash infra/scripts/setup-github-oidc.sh
```

## Tenant runtime
Not in this release. APIM can later front per-tenant backends.