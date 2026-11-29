// Loopback reverse proxy that lets OpenClaw reach bridge services whose
// StartOS binding is gated with `addSsl.auth`.
//
// StartOS 0.4.1 enforces a binding's proxy auth on its plaintext bridge
// address too, so a dependent has to send `Authorization: Bearer <key>`,
// where the key is the one the dependency publishes in `credentials.json`
// on its `public` volume. OpenClaw's channel clients take only a URL, so
// this daemon sits in between: it listens on 127.0.0.1, adds the header,
// and forwards plain requests and WebSocket upgrades to the bridge address.
//
// Routes come from BRIDGE_PROXY_ROUTES, a JSON array of
//   { listen: <loopback port>, target: "<host>:<port>", credentialsFile: "<path>" }
// The key is re-read from credentialsFile on every connection, so a rotated
// key takes effect without a restart. No key means no header: the request is
// forwarded as-is and the bridge's 401 reaches the client unchanged.

import http from 'node:http'
import { readFileSync } from 'node:fs'

const routes = JSON.parse(process.env.BRIDGE_PROXY_ROUTES ?? '[]')
if (!Array.isArray(routes) || routes.length === 0) {
  console.error('bridge-proxy: BRIDGE_PROXY_ROUTES is empty; nothing to do')
  process.exit(1)
}

// Headers that describe this hop rather than the request; `host` is set to
// the target and `authorization` to the dependency's key.
const DROP_HEADERS = new Set(['host', 'authorization', 'proxy-authorization'])

function readKey(route) {
  try {
    const key = JSON.parse(readFileSync(route.credentialsFile, 'utf8')).apiKey
    return typeof key === 'string' && key.length > 0 ? key : null
  } catch {
    return null
  }
}

function outboundHeaders(route, req) {
  const headers = {}
  for (const [name, value] of Object.entries(req.headers)) {
    if (!DROP_HEADERS.has(name)) headers[name] = value
  }
  headers.host = route.target
  const key = readKey(route)
  if (key) {
    headers.authorization = `Bearer ${key}`
    route.keyMissing = false
  } else if (!route.keyMissing) {
    route.keyMissing = true
    console.warn(
      `bridge-proxy: no apiKey in ${route.credentialsFile}; forwarding to ${route.target} without credentials`,
    )
  }
  return headers
}

function upstreamRequest(route, req) {
  const [host, port] = splitTarget(route.target)
  return http.request({
    host,
    port,
    method: req.method,
    path: req.url,
    headers: outboundHeaders(route, req),
  })
}

function splitTarget(target) {
  const at = target.lastIndexOf(':')
  return [target.slice(0, at), Number(target.slice(at + 1))]
}

function rawResponseHead(res) {
  const lines = [`HTTP/1.1 ${res.statusCode} ${res.statusMessage ?? ''}`]
  for (let i = 0; i < res.rawHeaders.length; i += 2) {
    lines.push(`${res.rawHeaders[i]}: ${res.rawHeaders[i + 1]}`)
  }
  return lines.join('\r\n') + '\r\n\r\n'
}

function serve(route) {
  const server = http.createServer((req, res) => {
    const upstream = upstreamRequest(route, req)
    upstream.on('response', (ures) => {
      res.writeHead(ures.statusCode, ures.statusMessage, ures.headers)
      ures.pipe(res)
    })
    upstream.on('error', (err) => {
      console.error(`bridge-proxy: ${route.target}: ${err.message}`)
      if (!res.headersSent) res.writeHead(502)
      res.end()
    })
    req.pipe(upstream)
  })

  // A WebSocket handshake: relay the 101 (or the bridge's refusal) verbatim,
  // then splice the two sockets together.
  server.on('upgrade', (req, socket, head) => {
    const upstream = upstreamRequest(route, req)
    const fail = (err) => {
      console.error(`bridge-proxy: ${route.target}: ${err.message}`)
      socket.destroy()
    }
    upstream.on('upgrade', (ures, usocket, uhead) => {
      socket.write(rawResponseHead(ures))
      if (uhead.length) socket.write(uhead)
      if (head.length) usocket.write(head)
      usocket.pipe(socket)
      socket.pipe(usocket)
      usocket.on('error', () => socket.destroy())
      socket.on('error', () => usocket.destroy())
    })
    upstream.on('response', (ures) => {
      // Not upgraded (401 from the gate, say). The body arrives decoded, so
      // the upstream's framing headers are not replayed.
      socket.write(
        `HTTP/1.1 ${ures.statusCode} ${ures.statusMessage ?? ''}\r\nConnection: close\r\n\r\n`,
      )
      ures.pipe(socket)
    })
    upstream.on('error', fail)
    socket.on('error', () => upstream.destroy())
    upstream.end()
  })

  server.on('error', (err) => {
    console.error(
      `bridge-proxy: listen 127.0.0.1:${route.listen}: ${err.message}`,
    )
    process.exit(1)
  })
  server.listen(route.listen, '127.0.0.1', () => {
    console.info(
      `bridge-proxy: 127.0.0.1:${route.listen} -> ${route.target} (key from ${route.credentialsFile})`,
    )
  })
  return server
}

const servers = routes.map(serve)
for (const signal of ['SIGTERM', 'SIGINT']) {
  process.on(signal, () => {
    for (const server of servers) server.close()
    process.exit(0)
  })
}
