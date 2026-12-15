# AKS + Kata tenant pool for JustUp

OpenClaw tenant pods use **Kata VM isolation** on Azure Linux (`workloadRuntime: KataVmIsolation`, `runtimeClassName: kata-vm-isolation`), matching `docs/g1-reference/G1-KATA-EXPERIMENT.md` and the existing **`aks-justup-g1`** cluster in `rg-justup-g1`.

No separate `KataVmIsolation` feature registration is required in this subscription — `Microsoft.ContainerService` is already registered.

## Production cluster

| Resource | Name |
| --- | --- |
| RG | `rg-justup-prod` |
| AKS | `aks-justup-prod-we` |
| ACR | **`crjustupprod`** (login server `crjustupprod.azurecr.io`) |
| Tenant pool | `tenantkata`, autoscale 1–2, default `Standard_D8as_v6` |

CI (`deploy-aks` job) assigns **AcrPull** on `crjustupprod` to the cluster kubelet identity after create.

### VM SKU fallback (capacity)

If `Standard_D8as_v6` fails in `westeurope`, redeploy with:

```bash
az deployment group create -g rg-justup-prod \
  --template-file infra/main.bicep \
  --parameters infra/main.bicepparam tenantPoolVmSize=Standard_D8ads_v6
# or Standard_D8as_v5 / two nodes Standard_D4as_v6 (adjust aks.bicep maxCount)
```

Record the chosen SKU in `PRODUCT-STATUS.md`.

## After cluster exists — kubelet → ACR

```bash
ACR_ID=$(az acr show -g rg-justup-prod -n crjustupprod --query id -o tsv)
KUBELET=$(az aks show -g rg-justup-prod -n aks-justup-prod-we --query identityProfile.kubeletidentity.objectId -o tsv)
az role assignment create --assignee "$KUBELET" --role AcrPull --scope "$ACR_ID"
```

(This is automated in `.github/workflows/deploy.yml`.)

## Platform manifests

Applied by CI from `services/k8s/system/`:

- `justup-system` namespace (control plane)
- In-cluster **model-proxy** (Entra WI → Azure OpenAI)
- **tenant-router** (internal LoadBalancer → per-tenant OpenClaw services)
- **provisioner** (watches Postgres `tenants`, applies Kata manifests)

## SKUs (estimate)

| Resource | SKU | ~USD/mo |
| --- | --- | --- |
| AKS control plane | Free tier | $0 |
| System pool | 1× Standard_D2s_v5 | ~$70 |
| Tenant pool | 1–2× Standard_D8as_v6 (Kata) | ~$150–300 |
| **Total AKS** | | **~$150–300** |

RG budget alert: **$450/mo**.