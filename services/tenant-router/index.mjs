import express from 'express'
import httpProxy from 'http-proxy'

const port = Number(process.env.PORT ?? 8080)
const proxy = httpProxy.createProxyServer({ changeOrigin: true, ws: true })

const app = express()
app.get('/healthz', (_req, res) => res.json({ ok: true }))

app.use('/tenant/:namespace', (req, res) => {
  const ns = req.params.namespace
  if (!/^t-[a-z0-9-]+$/.test(ns)) {
    res.status(400).json({ error: 'invalid namespace' })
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