#!/usr/bin/env bash
set -euo pipefail
GATEWAY="${1:?APIM gateway URL}"
SRC="${2:-web/public/staticwebapp.config.json}"
OUT="${3:-web/dist/staticwebapp.config.json}"

export GW="$GATEWAY"
export SRC OUT
node -e "
const fs = require('fs');
const path = require('path');
const gateway = process.env.GW.replace(/\/$/, '');
const cfg = JSON.parse(fs.readFileSync(process.env.SRC, 'utf8'));
cfg.routes = [{
  route: '/api/*',
  allowedRoles: ['anonymous', 'authenticated'],
  rewrite: gateway + '/api',
}];
fs.mkdirSync(path.dirname(process.env.OUT), { recursive: true });
fs.writeFileSync(process.env.OUT, JSON.stringify(cfg, null, 2) + '\\n');
console.log('SWA api proxy ->', gateway + '/api');
"