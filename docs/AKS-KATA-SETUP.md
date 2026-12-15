# AKS + Kata tenant pool for JustUp

OpenClaw tenant pods use **Kata VM isolation** on Azure Linux (`workloadRuntime: KataVmIsolation`, `runtimeClassName: kata-vm-isolation`), matching `docs/g1-reference/G1-KATA-EXPERIMENT.md`.

## Preview feature (Owner on subscription)

If `infra/main.bicep` is deployed with `deployAks=true` and the cluster fails on the Kata user pool:

```bash
az feature register --namespace Microsoft.ContainerService --name KataVmIsolation
az feature show --namespace Microsoft.ContainerService --name KataVmIsolation --query registrationState -o tsv
# Wait until "Registered"
az provider register --namespace Microsoft.ContainerService
```

After the cluster exists, grant ACR pull to the kubelet identity (Bicep cannot reference kubelet `principalId` at deploy time):

```bash
ACR_ID=$(az acr show -g rg-justup-prod -n acrjustupprod --query id -o tsv)
KUBELET=$(az aks show -g rg-justup-prod -n aks-justup-prod-we --query identityProfile.kubeletidentity.objectId -o tsv)
az role assignment create --assignee "$KUBELET" --role AcrPull --scope "$ACR_ID"
```

Then redeploy:

```bash
az deployment group create -g rg-justup-prod \
  --template-file infra/main.bicep \
  --parameters infra/main.bicepparam deployAks=true
```

## SKUs (estimate)

| Resource | SKU | ~USD/mo |
| --- | --- | --- |
| AKS control plane | Free tier | $0 |
| System pool | 1× Standard_D2s_v5 | ~$70 |
| Tenant pool | 1–2× Standard_D8as_v6 (Kata) | ~$150–300 |
| **Total AKS** | | **~$150–300** |

Combined with existing prod stack; RG budget alert raised to **$450/mo**.

## Next wiring

1. Deploy in-cluster **model-proxy** from `docs/g1-reference/model-proxy/proxy.py` (Entra → Azure OpenAI).
2. **Provisioner** (`services/provisioner`) watches `tenants` table or queue and applies manifests from `gen-v3.sh` / `tenant-a1.yaml` pattern.
3. API marks tenant `ready` when the gateway passes health checks inside the cluster.