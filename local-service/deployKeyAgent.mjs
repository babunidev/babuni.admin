import { spawn } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { deployKeyUsable } from './babuniDevConnections.mjs'
import { readWebsiteDeployConfig } from './websiteDeployConfig.mjs'

// Loads the one website deployment key into the desktop's existing SSH agent
// when Babuni presses the button. `ssh-add` asks for the passphrase through
// KDE's own password window (ksshaskpass), so the passphrase never reaches this
// service, the browser or a log. Nothing from HTTP selects a key or a command,
// no agent is started and no server is contacted.
const ASKPASS = '/usr/bin/ksshaskpass'
const QUICK_TIMEOUT = 8000
const PASSPHRASE_TIMEOUT = 3 * 60 * 1000
// What the password window needs to appear and to reach KWallet; the service's
// own tokens and settings are not passed on.
const PASSED_ON = ['PATH', 'HOME', 'USER', 'LOGNAME', 'LANG', 'LANGUAGE', 'SSH_AUTH_SOCK', 'DISPLAY',
  'WAYLAND_DISPLAY', 'XAUTHORITY', 'DBUS_SESSION_BUS_ADDRESS', 'XDG_RUNTIME_DIR', 'XDG_CONFIG_HOME',
  'XDG_CURRENT_DESKTOP', 'XDG_SESSION_TYPE', 'KDE_FULL_SESSION', 'KDE_SESSION_VERSION']

export function keyAgentEnvironment(env = process.env, askpass = ASKPASS) {
  const passed = {}
  for (const name of PASSED_ON) if (typeof env[name] === 'string') passed[name] = env[name]
  return { ...passed, SSH_ASKPASS: askpass, SSH_ASKPASS_REQUIRE: 'force' }
}

function run(command, args, env, timeout) {
  return new Promise(resolve => {
    // Its own process group, so a timeout also closes the password window.
    const child = spawn(command, args, { shell: false, detached: true, stdio: ['ignore', 'pipe', 'ignore'], env })
    let stdout = '', timedOut = false
    const timer = setTimeout(() => {
      timedOut = true
      try { process.kill(-child.pid, 'SIGKILL') } catch { /* already gone */ }
    }, timeout)
    child.stdout.on('data', chunk => { if (stdout.length < 65536) stdout += chunk.toString('utf8') })
    child.on('error', () => { clearTimeout(timer); resolve({ code: null, stdout: '', timedOut }) })
    child.on('close', code => { clearTimeout(timer); resolve({ code, stdout, timedOut }) })
  })
}

async function agentHolds(fingerprint, env) {
  const { code, stdout } = await run('ssh-add', ['-l', '-E', 'sha256'], env, QUICK_TIMEOUT)
  if (code !== 0 && code !== 1) return null // 1: the agent answers but holds no keys
  return stdout.split('\n').some(line => line.split(/\s+/).includes(fingerprint))
}

let active = false

export async function loadDeployKey({ env = process.env, keyPath, askpass = ASKPASS,
  timeout = PASSPHRASE_TIMEOUT } = {}) {
  if (active) return { ok: false, error: 'DEPLOY_KEY_BUSY' }
  active = true
  try {
    if (!keyPath) {
      const deploy = await readWebsiteDeployConfig(env)
      if (!deploy.ok) return { ok: false, error: deploy.code }
      keyPath = deploy.config.sshIdentityFile
    }
    if (!await deployKeyUsable(keyPath)) return { ok: false, error: 'PORTFOLIO_DEPLOY_KEY_UNAVAILABLE' }
    if (!env.SSH_AUTH_SOCK) return { ok: false, error: 'DEPLOY_KEY_AGENT_UNAVAILABLE' }
    const childEnv = keyAgentEnvironment(env, askpass)
    const listed = await run('ssh-keygen', ['-lf', keyPath + '.pub', '-E', 'sha256'], childEnv, QUICK_TIMEOUT)
    const fingerprint = listed.code === 0 ? /\bSHA256:[A-Za-z0-9+/]+/.exec(listed.stdout)?.[0] : null
    if (!fingerprint) return { ok: false, error: 'PORTFOLIO_DEPLOY_KEY_UNAVAILABLE' }
    const held = await agentHolds(fingerprint, childEnv)
    if (held === null) return { ok: false, error: 'DEPLOY_KEY_AGENT_UNAVAILABLE' }
    if (held) return { ok: true, alreadyLoaded: true }
    if (!env.DISPLAY && !env.WAYLAND_DISPLAY) return { ok: false, error: 'DEPLOY_KEY_WINDOW_UNAVAILABLE' }
    try { accessSync(askpass, constants.X_OK) } catch { return { ok: false, error: 'DEPLOY_KEY_WINDOW_UNAVAILABLE' } }
    const added = await run('ssh-add', [keyPath], childEnv, timeout)
    if (added.timedOut) return { ok: false, error: 'DEPLOY_KEY_TIMEOUT' }
    // Trust the agent's own list, not only the exit code.
    if (added.code !== 0 || !await agentHolds(fingerprint, childEnv)) return { ok: false, error: 'DEPLOY_KEY_NOT_ADDED' }
    return { ok: true, alreadyLoaded: false }
  } finally { active = false }
}
