import express from 'express'
import httpProxy from 'http-proxy'

const port = Number(process.env.PORT ?? 8080)
const proxy = httpProxy.createProxyServer({ changeOrigin: true, ws: true })
const INTERNAL_API_URL = (process.env.INTERNAL_API_URL ?? '').replace(/\/$/, '')
const PLUGIN_BROKER_SECRET = process.env.PLUGIN_BROKER_SECRET ?? ''

const app = express()
app.get('/healthz', (_req, res) => res.json({ ok: true }))

app.use('/tenant/:namespace/broker', express.json({ limit: '512kb' }), async (req, res) => {
  const ns = req.params.namespace
  if (!/^t-[a-z0-9-]+$/.test(ns)) {
    res.status(400).json({ error: 'invalid namespace' })
    return
  }
  if (!INTERNAL_API_URL || !PLUGIN_BROKER_SECRET) {
    res.status(503).json({ error: 'broker not configured' })
    return
  }

  const provider = req.path.startsWith('/microsoft') ? 'microsoft' : req.path.startsWith('/google') ? 'google' : null
  if (!provider) {
    res.status(404).json({ error: 'unknown provider' })
    return
  }
  const tail = req.path.replace(/^\/(google|microsoft)/, '') || '/'
  const query = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''
  const url = `${INTERNAL_API_URL}/v1/internal/plugins/broker/${provider}${tail}${query}`

  try {
    const upstream = await fetch(url, {
      method: req.method,
      headers: {
        'Content-Type': req.get('content-type') ?? 'application/json',
        'X-JustUp-Broker-Secret': PLUGIN_BROKER_SECRET,
        'X-JustUp-Tenant-Namespace': ns,
        'X-JustUp-User-Confirmed': req.get('x-justup-user-confirmed') ?? '',
      },
      body: ['GET', 'HEAD'].includes(req.method.toUpperCase()) ? undefined : JSON.stringify(req.body ?? {}),
    })
    const text = await upstream.text()
    res.status(upstream.status)
    const type = upstream.headers.get('content-type')
    if (type) res.setHeader('content-type', type)
    res.send(text)
  } catch (err) {
    console.error('broker proxy error', ns, err)
    res.status(502).json({ error: 'broker proxy failed' })
  }
})

app.use('/tenant/:namespace', (req, res) => {
  const ns = req.params.namespace
  if (!/^t-[a-z0-9-]+$/.test(ns)) {
    res.status(400).json({ error: 'invalid namespace' })
    return
  }
  if (req.url?.startsWith('/broker')) {
    res.status(404).json({ error: 'broker route miss' })
    return
  }
  const target = `http://openclaw.${ns}.svc.cluster.local:18789`
  const rest = req.url || '/'
  req.url = rest
  proxy.web(req, res, { target }, (err) => {
    console.error('proxy error', ns, err)
    if (!res.headersSent) res.status(502).json({ error: 'tenant unreachable' })
  })
})

const server = app.listen(port, () => console.log(`tenant-router :${port}`))
server.on('upgrade', (req, socket, head) => {
  const match = req.url?.match(/^\/tenant\/(t-[a-z0-9-]+)/)
  if (!match) {
    socket.destroy()
    return
  }
  const target = `http://openclaw.${match[1]}.svc.cluster.local:18789`
  req.url = req.url.slice(match[0].length) || '/'
  proxy.ws(req, socket, head, { target })
})