import assert from 'node:assert/strict'
import { test } from 'node:test'
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { keyAgentEnvironment, loadDeployKey } from '../local-service/deployKeyAgent.mjs'

// Fake ssh-add and ssh-keygen: no real agent, key or password window is used.
function fixture(addScript = 'touch "$HOME/added"; exit 0') {
  const root = mkdtempSync(join(tmpdir(), 'babuni-deploy-key-'))
  const bin = join(root, 'bin'), keyPath = join(root, 'key'), askpass = join(root, 'askpass')
  mkdirSync(bin)
  const script = (path, body) => writeFileSync(path, '#!/bin/sh\n' + body + '\n', { mode: 0o700 })
  writeFileSync(keyPath, 'synthetic', { mode: 0o600 })
  script(askpass, 'exit 0')
  script(join(bin, 'ssh-keygen'), 'echo "256 SHA256:Fixture+Key/1 test (ED25519)"')
  script(join(bin, 'ssh-add'), [
    'if [ "$1" = "-l" ]; then',
    '  [ -f "$HOME/no-agent" ] && exit 2',
    '  [ -f "$HOME/added" ] && echo "256 SHA256:Fixture+Key/1 test (ED25519)" && exit 0',
    '  echo "256 SHA256:Another test (ED25519)"; exit 0',
    'fi',
    'echo "$@|$SSH_ASKPASS_REQUIRE|$SSH_ASKPASS|$BABUNI_LOCAL_SERVICE_TOKEN" >> "$HOME/calls"',
    addScript,
  ].join('\n'))
  const env = { PATH: bin + ':' + process.env.PATH, HOME: root, SSH_AUTH_SOCK: join(root, 'sock'),
    DISPLAY: ':77', BABUNI_LOCAL_SERVICE_TOKEN: 'secret' }
  return { root, keyPath, options: { env, keyPath, askpass }, askpass, calls: join(root, 'calls'),
    end: () => rmSync(root, { recursive: true, force: true }) }
}

test('adds only the deployment key through the password window, once', async () => {
  const f = fixture()
  try {
    assert.deepEqual(await loadDeployKey(f.options), { ok: true, alreadyLoaded: false })
    assert.deepEqual(await loadDeployKey(f.options), { ok: true, alreadyLoaded: true })
    assert.equal(readFileSync(f.calls, 'utf8'), `${f.keyPath}|force|${f.askpass}|\n`)
  } finally { f.end() }
})

test('a cancelled window, a timeout and a silent failure are reported', async () => {
  for (const [script, error, timeout] of [
    ['exit 1', 'DEPLOY_KEY_NOT_ADDED', 5000],
    ['exit 0', 'DEPLOY_KEY_NOT_ADDED', 5000],
    ['sleep 30', 'DEPLOY_KEY_TIMEOUT', 200],
  ]) {
    const f = fixture(script)
    try { assert.deepEqual(await loadDeployKey({ ...f.options, timeout }), { ok: false, error }) } finally { f.end() }
  }
})

test('a second press while the window is open does not open another', async () => {
  const f = fixture('sleep 0.3; touch "$HOME/added"')
  try {
    const first = loadDeployKey(f.options)
    assert.deepEqual(await loadDeployKey(f.options), { ok: false, error: 'DEPLOY_KEY_BUSY' })
    assert.equal((await first).ok, true)
  } finally { f.end() }
})

test('stops before ssh-add without an agent, a desktop or a private key file', async () => {
  const f = fixture()
  try {
    const { env } = f.options
    const code = async options => (await loadDeployKey({ ...f.options, ...options })).error
    assert.equal(await code({ env: { ...env, SSH_AUTH_SOCK: undefined } }), 'DEPLOY_KEY_AGENT_UNAVAILABLE')
    assert.equal(await code({ env: { ...env, DISPLAY: undefined } }), 'DEPLOY_KEY_WINDOW_UNAVAILABLE')
    assert.equal(await code({ askpass: join(f.root, 'missing') }), 'DEPLOY_KEY_WINDOW_UNAVAILABLE')
    writeFileSync(join(f.root, 'no-agent'), '')
    assert.equal(await code({}), 'DEPLOY_KEY_AGENT_UNAVAILABLE')
    chmodSync(f.keyPath, 0o644)
    assert.equal(await code({}), 'PORTFOLIO_DEPLOY_KEY_UNAVAILABLE')
    assert.equal(existsSync(f.calls), false)
  } finally { f.end() }
})

test('service settings are not passed to the password window', () => {
  const env = keyAgentEnvironment({ BABUNI_LOCAL_SERVICE_TOKEN: 'secret', DISPLAY: ':0' })
  assert.equal(env.BABUNI_LOCAL_SERVICE_TOKEN, undefined)
  assert.equal(env.DISPLAY, ':0')
})
