const COPY_REQUEST_HEADERS = new Set([
  'accept',
  'content-type',
  'cookie',
  'origin',
  'referer',
  'user-agent',
  'if-none-match',
  'if-modified-since',
])

module.exports = async function (context, req) {
  const gateway = (process.env.APIM_GATEWAY_URL || '').replace(/\/$/, '')
  if (!gateway) {
    context.res = { status: 500, body: { error: 'APIM_GATEWAY_URL not configured' } }
    return
  }

  let apiSubpath = (req.params && req.params.path) || ''
  const original =
    req.headers['x-ms-original-url'] ||
    req.headers['x-original-url'] ||
    req.headers['x-forwarded-url'] ||
    ''
  if (original) {
    try {
      const p = original.startsWith('http') ? new URL(original).pathname : original
      apiSubpath = p.replace(/^\/api\/?/, '')
    } catch {
      apiSubpath = original.replace(/^\/api\/?/, '')
    }
  } else if (req.url) {
    const p = req.url.split('?')[0]
    apiSubpath = p.replace(/^\/api\/?/, '').replace(/^\/proxy\/?/, '')
  }
  const query = req.url && req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : ''
  const target = `${gateway}/api/${apiSubpath}${query}`

  const headers = {}
  for (const [key, value] of Object.entries(req.headers || {})) {
    const lower = key.toLowerCase()
    if (COPY_REQUEST_HEADERS.has(lower) && value) {
      headers[key] = value
    }
  }
  if (process.env.APIM_SUBSCRIPTION_KEY) {
    headers['Ocp-Apim-Subscription-Key'] = process.env.APIM_SUBSCRIPTION_KEY
  }

  const init = { method: req.method, headers, redirect: 'manual' }
  if (req.method !== 'GET' && req.method !== 'HEAD' && req.body !== undefined) {
    init.body =
      typeof req.body === 'string' || Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body)
  }

  let resp
  try {
    resp = await fetch(target, init)
  } catch (err) {
    context.log('proxy fetch failed', err)
    context.res = { status: 502, body: { error: 'Upstream request failed' } }
    return
  }

  const outHeaders = {}
  resp.headers.forEach((value, key) => {
    const lower = key.toLowerCase()
    if (lower === 'transfer-encoding' || lower === 'connection') return
    outHeaders[key] = value
  })

  const body = await resp.text()
  context.res = {
    status: resp.status,
    headers: outHeaders,
    body,
  }
}