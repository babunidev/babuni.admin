import { createServer, request as httpRequest } from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { readFile, stat, realpath } from 'node:fs/promises'
import { extname, resolve, sep } from 'node:path'

// The desktop app's loopback web server. It serves the built UI from `dist/`
// and makes the same request checks as the Vite dev server for `npm run dev`
// (`vite/localSessionGuard.ts`), then forwards `/local-connections-api` to the
// local service with the service key. Unlike the dev server it never gives out
// the session token: Electron adds it to its own window's requests
// (`desktop/sessionHeader.mjs`). The page sees neither token nor service key;
// nothing here listens beyond 127.0.0.1.

const LOOPBACK = ['127.0.0.1', '::1', '::ffff:127.0.0.1']
const API = '/local-connections-api'
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.woff': 'font/woff', '.txt': 'text/plain; charset=utf-8',
}
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; " +
  "img-src 'self' data: blob: https:; font-src 'self' data:; connect-src 'self'; " +
  "object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
// Only these request headers travel on to the local service.
const FORWARDED = ['content-type', 'accept', 'origin', 'sec-fetch-site', 'x-babuni-local']

function equal(a, b) {
  if (typeof a !== 'string') return false
  const left = Buffer.from(a)
  const right = Buffer.from(b)
  return left.length === right.length && timingSafeEqual(left, right)
}
function deny(res, code, error) {
  res.writeHead(code, {'Content-Type':'application/json; charset=utf-8', 'Cache-Control':'no-store'})
  res.end(JSON.stringify({error}))
}

/** Same rules as the dev server's session guard, except that every path needs
 * the session already; returns true once it has answered. */
function guardApi(req, res, uiPort, sessionToken) {
  const host = req.headers.host
  const requestedOrigin = 'http://' + host
  const origin = req.headers.origin
  const site = req.headers['sec-fetch-site']
  if (origin && origin !== requestedOrigin) return deny(res, 403, 'ORIGIN_DENIED'), true
  if (site && !['same-origin', 'none'].includes(site)) return deny(res, 403, 'CROSS_SITE_DENIED'), true
  if (req.headers['x-babuni-local'] !== '1') return deny(res, 403, 'ACCESS_DENIED'), true
  if (req.method !== 'GET' && origin !== requestedOrigin) return deny(res, 403, 'ORIGIN_REQUIRED'), true
  if (!equal(req.headers['x-babuni-session'], sessionToken)) return deny(res, 403, 'LOCAL_SESSION_REQUIRED'), true
  const path = new URL(req.url, 'http://127.0.0.1').pathname
  if (path === API + '/session') {
    if (req.method !== 'GET') return deny(res, 405, 'METHOD_NOT_ALLOWED'), true
    res.writeHead(200, {'Content-Type':'application/json; charset=utf-8',
      'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'})
    res.end(JSON.stringify({managed: true}))
    return true
  }
  return false
}

function forward(req, res, servicePort, serviceToken) {
  const headers = {host: '127.0.0.1:' + servicePort, 'x-babuni-service-key': serviceToken}
  for (const name of FORWARDED) if (req.headers[name] !== undefined) headers[name] = req.headers[name]
  if (req.headers['content-length'] !== undefined) headers['content-length'] = req.headers['content-length']
  const upstream = httpRequest({host: '127.0.0.1', port: servicePort, method: req.method,
    path: req.url, headers}, reply => {
    res.writeHead(reply.statusCode || 502, reply.headers)
    reply.pipe(res)
  })
  upstream.on('error', () => { if (!res.headersSent) deny(res, 502, 'LOCAL_SERVICE_UNAVAILABLE'); else res.destroy() })
  res.on('close', () => { if (!res.writableFinished) upstream.destroy() })
  req.pipe(upstream)
}

async function serveFile(req, res, distDir) {
  if (!['GET', 'HEAD'].includes(req.method)) return deny(res, 405, 'METHOD_NOT_ALLOWED')
  let path
  try { path = decodeURIComponent(new URL(req.url, 'http://127.0.0.1').pathname) } catch { return deny(res, 400, 'BAD_PATH') }
  const root = await realpath(resolve(distDir)).catch(() => null)
  if (!root) return deny(res, 503, 'UI_NOT_BUILT')
  let file = resolve(root, '.' + path)
  if (file !== root && !file.startsWith(root + sep)) return deny(res, 404, 'NOT_FOUND')
  const actual = await realpath(file).catch(() => null)
  if (actual && actual !== file) return deny(res, 404, 'NOT_FOUND')
  let info = actual ? await stat(actual).catch(() => null) : null
  // Client-side routes (no file extension) get the app page; missing assets stay 404.
  if (!info?.isFile()) {
    if (extname(path)) return deny(res, 404, 'NOT_FOUND')
    file = resolve(root, 'index.html')
    const index = await realpath(file).catch(() => null)
    if (index !== file) return deny(res, 503, 'UI_NOT_BUILT')
    info = await stat(index).catch(() => null)
    if (!info?.isFile()) return deny(res, 503, 'UI_NOT_BUILT')
  }
  const type = TYPES[extname(file).toLowerCase()] || 'application/octet-stream'
  const hashed = file.startsWith(resolve(root, 'assets') + sep)
  const bytes = req.method === 'HEAD' ? null : await readFile(file)
  res.writeHead(200, {'Content-Type': type, 'Content-Length': bytes ? bytes.length : info.size,
    'Cache-Control': hashed ? 'public, max-age=31536000, immutable' : 'no-cache',
    'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': CSP, 'Referrer-Policy': 'no-referrer'})
  if (req.method === 'HEAD') return res.end()
  res.end(bytes)
}

export function createUiGateway({distDir, uiPort, servicePort, serviceToken, sessionToken}) {
  if (typeof serviceToken !== 'string' || serviceToken.length < 32 ||
    typeof sessionToken !== 'string' || sessionToken.length < 32) throw new Error('Missing per-run tokens')
  for (const port of [uiPort, servicePort]) {
    if (!Number.isInteger(port) || port < 1024 || port > 65535) throw new Error('Invalid port')
  }
  return createServer((req, res) => {
    if (!LOOPBACK.includes(req.socket.remoteAddress) ||
      !['127.0.0.1:' + uiPort, 'localhost:' + uiPort].includes(req.headers.host ?? '')) {
      return deny(res, 403, 'LOCAL_ONLY')
    }
    const url = req.url || '/'
    if (url === API || url.startsWith(API + '/') || url.startsWith(API + '?')) {
      if (guardApi(req, res, uiPort, sessionToken)) return
      return forward(req, res, servicePort, serviceToken)
    }
    serveFile(req, res, distDir).catch(() => { if (!res.headersSent) deny(res, 500, 'READ_FAILED') })
  })
}
