#!/usr/bin/env bash
# SWA Free cannot rewrite to external URLs; route /api to the managed Functions proxy (staticwebapp-api/).
set -euo pipefail
SRC="${1:-web/public/staticwebapp.config.json}"
OUT="${2:-web/dist/staticwebapp.config.json}"

export SRC OUT
node -e "
const fs = require('fs');
const path = require('path');
const cfg = JSON.parse(fs.readFileSync(process.env.SRC, 'utf8'));
cfg.routes = [
  {
    route: '/api/*',
    methods: ['GET', 'POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS', 'HEAD'],
    allowedRoles: ['anonymous', 'authenticated'],
    rewrite: '/api/proxy',
  },
];
fs.mkdirSync(path.dirname(process.env.OUT), { recursive: true });
fs.writeFileSync(process.env.OUT, JSON.stringify(cfg, null, 2) + '\\n');
console.log('SWA /api/* -> /api/proxy (Functions APIM proxy)');
"