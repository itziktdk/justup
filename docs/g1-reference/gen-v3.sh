#!/usr/bin/env bash
# gen.sh NS RUNTIME CPU_LIMIT SLIM(0|1) [CPU_REQ] -> applies ephemeral-storage tenant
set -euo pipefail
cd /workspace/justup-g1
NS=$1; RT=$2; CPU=$3; SLIM=$4; REQ=250m; [ $# -ge 5 ] && REQ=$5; T=$(echo $NS | sed 's/^t-//')
mkdir -p gen
python3 - "$T" "$SLIM" > gen/$NS-openclaw.json <<'PY'
import json,sys
t,slim=sys.argv[1],sys.argv[2]
c=json.load(open('manifests/tenant-a1-openclaw.json'))
c['agents']['entries']['default']['name']='JustUp G1 tenant '+t
c['models']['providers']['justup']['headers']['X-JustUp-Tenant']=t
if slim=='1': c['plugins']={'allow':['memory-core','openai']}
print(json.dumps(c,indent=1))
PY
printf '# JustUp G1 test tenant %s\nAnswer briefly.\n' $T > gen/$NS-AGENTS.md
awk 'BEGIN{RS="\n---\n"; ORS="\n---\n"} !/kind: ConfigMap/ && !/kind: PersistentVolumeClaim/' manifests/tenant-a1.yaml \
 | sed -e "s/t-a1/$NS/g" -e "s/tenant: a1/tenant: $T/g" -e "s/runtimeClassName: kata-vm-isolation.*/runtimeClassName: $RT/" \
   -e "s/requests: { memory: 1Gi, cpu: 250m }, limits: { memory: 2Gi, cpu: \"1\" }/requests: { memory: 1Gi, cpu: $REQ }, limits: { memory: 2Gi, cpu: \"$CPU\" }/" \
   -e "s/- { name: openclaw-home, persistentVolumeClaim: { claimName: openclaw-home-pvc } }/- { name: openclaw-home, emptyDir: { sizeLimit: 2Gi } }/" | sed -e 's#{ name: openclaw-home, mountPath: /home/node/.openclaw }#{ name: openclaw-home, mountPath: /home/node }#' -e 's#\["sh","-c","set -eu; #["sh","-c","set -eu; mkdir -p /home/node/.openclaw; chmod 700 /home/node/.openclaw; #' | python3 -c "
import sys,re
y=sys.stdin.read()
y=re.sub(r'      initContainers:.*?(?=      containers:)','',y,flags=re.S)
y=y.replace('command: [\"node\",\"/app/dist/index.js\",\"gateway\",\"run\"]','command: [\"sh\",\"-c\",\"mkdir -p /home/node/.openclaw/workspace; chmod 700 /home/node /home/node/.openclaw; cp /config/openclaw.json /home/node/.openclaw/; cp /config/AGENTS.md /home/node/.openclaw/workspace/; exec node /app/dist/index.js gateway run\"]')
y=y.replace('- { name: tmp-volume, mountPath: /tmp, subPath: gateway-tmp }','- { name: tmp-volume, mountPath: /tmp }\n            - { name: config, mountPath: /config }')
print(y)
" > gen/$NS.yaml
sed -e "s/t-a1/$NS/g" manifests/tenant-a1-netpol-model.yaml > gen/$NS-netpol.yaml
if [ -n "${POOL:-}" ]; then python3 - "$NS" "$POOL" <<'PY2'
import sys,re
ns,pool=sys.argv[1:3]
f='gen/%s.yaml'%ns
y=open(f).read()
y=re.sub(r'^( *)(runtimeClassName: .*)$', lambda m: m.group(1)+m.group(2)+'\n'+m.group(1)+'nodeSelector: { agentpool: '+pool+' }', y, count=1, flags=re.M)
open(f,'w').write(y)
PY2
fi
python3 probes.py $NS
kubectl apply -f gen/$NS.yaml >/dev/null 2>&1 || true
kubectl apply -f gen/$NS.yaml -f gen/$NS-netpol.yaml >/dev/null
kubectl -n $NS create configmap openclaw-config --from-file=openclaw.json=gen/$NS-openclaw.json --from-file=AGENTS.md=gen/$NS-AGENTS.md --dry-run=client -o yaml | kubectl apply -f - >/dev/null
kubectl -n $NS get secret openclaw-secrets >/dev/null 2>&1 || kubectl -n $NS create secret generic openclaw-secrets --from-literal=OPENCLAW_GATEWAY_TOKEN=$(openssl rand -hex 24) >/dev/null
