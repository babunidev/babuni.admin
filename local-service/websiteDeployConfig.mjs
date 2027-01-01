import { lstat, readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'

// The website deployment login and key path belong to the operator's server,
// so they live in an owner-only file outside the repository. The shape is in
// config/website-deploy.example.json. It holds no key or passphrase.
const SSH_USER = /^[a-z_][a-z0-9_-]{0,31}$/

export function websiteDeployConfigPath(env = process.env) {
  return env.BABUNI_WEBSITE_DEPLOY_CONFIG ||
    join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'babuni-admin', 'website-deploy.json')
}

export async function readWebsiteDeployConfig(env = process.env) {
  const path = websiteDeployConfigPath(env)
  let stat
  try { stat = await lstat(path) }
  catch { return { ok: false, code: 'PORTFOLIO_DEPLOY_CONFIG_MISSING' } }
  const invalid = { ok: false, code: 'PORTFOLIO_DEPLOY_CONFIG_INVALID' }
  if (!stat.isFile() || stat.size > 4096 || (stat.mode & 0o077) !== 0 ||
      (typeof process.getuid === 'function' && stat.uid !== process.getuid())) return invalid
  let config
  try { config = JSON.parse(await readFile(path, 'utf8')) } catch { return invalid }
  if (!config || typeof config !== 'object' || Object.keys(config).sort().join(',') !== 'sshIdentityFile,sshUser' ||
      typeof config.sshUser !== 'string' || !SSH_USER.test(config.sshUser) ||
      typeof config.sshIdentityFile !== 'string' || !isAbsolute(config.sshIdentityFile)) return invalid
  return { ok: true, config: { sshUser: config.sshUser, sshIdentityFile: config.sshIdentityFile } }
}
