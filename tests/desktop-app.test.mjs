import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, rmSync, writeFileSync, utimesSync, symlinkSync } from 'node:fs'
import { createServer, request as httpRequest } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { createUiGateway } from '../local-service/uiGateway.mjs'
import { attachSessionHeader } from '../desktop/sessionHeader.mjs'
import { needsBuild, recordBuild, sourceVersion } from '../desktop/buildCheck.mjs'

const listen = (server) => new Promise(r => server.listen(0, '127.0.0.1', () => r(server.address().port)))
const close = (server) => new Promise(r => server.close(r))

function call(port, path, {method = 'GET', headers = {}, body} = {}) {
  return new Promise((resolve, reject) => {
    const req = httpRequest({host: '127.0.0.1', port, path, method,
      headers: {host: '127.0.0.1:' + port, ...headers}}, res => {
      let text = ''
      res.on('data', d => { text += d })
      res.on('end', () => resolve({status: res.statusCode, headers: res.headers, text}))
    })
    req.on('error', reject)
    req.end(body)
  })
}

async function setup() {
  const base = mkdtempSync(join(tmpdir(), 'babuni-gateway-'))
  const dir = join(base, 'dist')
  mkdirSync(join(dir, 'assets'), {recursive: true})
  writeFileSync(join(dir, 'index.html'), '<!doctype html><title>app</title>')
  writeFileSync(join(dir, 'assets', 'app-1.js'), 'console.log(1)')
  writeFileSync(join(base, 'babuni-gateway-secret.txt'), 'secret')
  const seen = []
  const service = createServer((req, res) => {
    let body = ''
    req.on('data', d => { body += d })
    req.on('end', () => {
      seen.push({url: req.url, method: req.method, headers: req.headers, body})
      res.writeHead(200, {'content-type': 'application/json'})
      res.end(JSON.stringify({ok: true}))
    })
  })
  const servicePort = await listen(service)
  const serviceToken = randomBytes(32).toString('hex')
  const sessionToken = randomBytes(32).toString('hex')
  // Bind on an ephemeral port first to learn it, then build the gateway for that port.
  const probe = createServer()
  const uiPort = await listen(probe)
  await close(probe)
  const gateway = createUiGateway({distDir: dir, uiPort, servicePort, serviceToken, sessionToken})
  await new Promise(r => gateway.listen(uiPort, '127.0.0.1', r))
  const origin = 'http://127.0.0.1:' + uiPort
  return {dir, seen, uiPort, serviceToken, sessionToken, origin,
    done: async () => { await close(gateway); await close(service); rmSync(base, {recursive: true, force: true}) }}
}

test('gateway serves the built UI, routes to index.html and stays inside dist', async () => {
  const g = await setup()
  try {
    const page = await call(g.uiPort, '/babuni-dev/statistics')
    assert.equal(page.status, 200)
    assert.match(page.text, /<title>app/)
    assert.match(page.headers['content-security-policy'], /default-src 'self'/)
    const asset = await call(g.uiPort, '/assets/app-1.js')
    assert.equal(asset.status, 200)
    assert.match(asset.headers['content-type'], /javascript/)
    assert.equal((await call(g.uiPort, '/assets/missing.js')).status, 404)
    assert.equal((await call(g.uiPort, '/../babuni-gateway-secret.txt')).status, 404)
    assert.equal((await call(g.uiPort, '/%2e%2e/babuni-gateway-secret.txt')).status, 404)
    assert.equal((await call(g.uiPort, '/', {headers: {host: 'evil.example'}})).status, 403)
    assert.equal((await call(g.uiPort, '/', {method: 'POST'})).status, 405)
  } finally { await g.done() }
})

test('gateway rejects linked static files and linked directories', async () => {
  const g = await setup()
  try {
    symlinkSync(join(g.dir, '..', 'babuni-gateway-secret.txt'), join(g.dir, 'linked.txt'))
    symlinkSync(join(g.dir, '..'), join(g.dir, 'linked-dir'))
    assert.equal((await call(g.uiPort, '/linked.txt')).status, 404)
    assert.equal((await call(g.uiPort, '/linked-dir/babuni-gateway-secret.txt')).status, 404)
    assert.equal((await call(g.uiPort, '/assets/app-1.js')).status, 200)
  } finally { await g.done() }
})

test('gateway never hands out the session token and forwards with the service key', async () => {
  const g = await setup()
  try {
    const local = {'x-babuni-local': '1'}
    assert.equal((await call(g.uiPort, '/local-connections-api/session')).status, 403)
    const asked = await call(g.uiPort, '/local-connections-api/session', {headers: local})
    assert.equal(asked.status, 403, 'asking without the session gets nothing')
    assert.ok(!asked.text.includes(g.sessionToken))
    const own = {...local, 'x-babuni-session': g.sessionToken}
    assert.equal((await call(g.uiPort, '/local-connections-api/session',
      {headers: {...own, origin: 'http://evil.example'}})).status, 403)
    assert.equal((await call(g.uiPort, '/local-connections-api/session',
      {headers: {...own, 'sec-fetch-site': 'cross-site'}})).status, 403)
    const session = await call(g.uiPort, '/local-connections-api/session', {headers: own})
    assert.equal(session.status, 200)
    assert.deepEqual(JSON.parse(session.text), {managed: true})

    assert.equal((await call(g.uiPort, '/local-connections-api/health', {headers: local})).status, 403)
    assert.equal(g.seen.length, 0)
    const withSession = {...local, 'x-babuni-session': g.sessionToken}
    assert.equal((await call(g.uiPort, '/local-connections-api/portfolio/check',
      {method: 'POST', headers: withSession, body: '{}'})).status, 403, 'a write needs the page origin')
    const ok = await call(g.uiPort, '/local-connections-api/portfolio/check', {method: 'POST',
      headers: {...withSession, origin: g.origin, 'content-type': 'application/json', 'x-extra': 'drop'}, body: '{"a":1}'})
    assert.equal(ok.status, 200)
    assert.equal(g.seen.length, 1)
    const forwarded = g.seen[0]
    assert.equal(forwarded.url, '/local-connections-api/portfolio/check')
    assert.equal(forwarded.body, '{"a":1}')
    assert.equal(forwarded.headers['x-babuni-service-key'], g.serviceToken)
    assert.equal(forwarded.headers['x-babuni-session'], undefined)
    assert.equal(forwarded.headers['x-extra'], undefined)
    assert.equal(forwarded.headers.origin, g.origin)
  } finally { await g.done() }
})

test('Electron adds the session only to API requests of its own window', () => {
  let filter, listener
  attachSessionHeader({onBeforeSendHeaders: (f, l) => { filter = f; listener = l }},
    {origin: 'http://127.0.0.1:5280', token: 'fixture-token', isOwnWindow: id => id === 7})
  assert.deepEqual(filter, {urls: ['http://127.0.0.1:5280/local-connections-api*']})
  const headers = (url, webContentsId, requestHeaders = {Accept: '*/*'}) => {
    let result
    listener({url, webContentsId, requestHeaders}, value => { result = value.requestHeaders })
    return result
  }
  const api = 'http://127.0.0.1:5280/local-connections-api'
  assert.deepEqual(headers(api + '/health', 7), {Accept: '*/*', 'X-Babuni-Session': 'fixture-token'})
  assert.deepEqual(headers(api, 7, {'x-babuni-session': 'page value'}), {'X-Babuni-Session': 'fixture-token'})
  for (const [url, id] of [[api + '/health', 8], [api + '/health', undefined], [api + 'x/health', 7],
    ['http://127.0.0.1:5281/local-connections-api/health', 7]]) {
    assert.equal(headers(url, id)['X-Babuni-Session'], undefined, url)
  }
})

test('gateway refuses to start without strong per-run tokens', () => {
  assert.throws(() => createUiGateway({distDir: '.', uiPort: 5280, servicePort: 5291,
    serviceToken: 'short', sessionToken: 'x'.repeat(64)}))
})

test('desktop build check rebuilds after a source change', async () => {
  const root = mkdtempSync(join(tmpdir(), 'babuni-build-check-'))
  try {
    mkdirSync(join(root, 'src'))
    writeFileSync(join(root, 'src', 'a.ts'), 'a')
    assert.equal(await needsBuild(root), true, 'no dist yet')
    mkdirSync(join(root, 'dist'))
    writeFileSync(join(root, 'dist', 'index.html'), 'x')
    await recordBuild(root, await sourceVersion(root))
    assert.equal(await needsBuild(root), false)
    const later = new Date(Date.now() + 60_000)
    utimesSync(join(root, 'src', 'a.ts'), later, later)
    assert.equal(await needsBuild(root), true, 'edited source')
  } finally { rmSync(root, {recursive: true, force: true}) }
})
