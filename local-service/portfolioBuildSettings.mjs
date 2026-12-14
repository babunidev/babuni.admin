import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'

// The one saved build choice for babuni.dev releases made from this admin:
// whether the website is built with PUBLIC_VISITOR_STATISTICS=true. Every
// site check, site publish and "Publish everything" reads it, so a check and
// the publish after it always build the same way, and a shell variable left
// over (or missing) after a restart cannot change it. Off unless Babuni turns it on.

export function buildSettingsPath(env = process.env) {
  return env.BABUNI_PORTFOLIO_BUILD_SETTINGS ||
    join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'babuni-admin', 'portfolio-build.json')
}

export async function readBuildSettings(env = process.env) {
  try {
    const value = JSON.parse(await readFile(buildSettingsPath(env), 'utf8'))
    return { visitorStatistics: value?.visitorStatistics === true }
  } catch { return { visitorStatistics: false } }
}

export async function writeBuildSettings(settings, env = process.env) {
  if (typeof settings?.visitorStatistics !== 'boolean') throw new Error('SETTING_INVALID')
  const path = buildSettingsPath(env)
  await mkdir(dirname(path), { recursive: true, mode: 0o700 })
  const temporary = path + '.tmp'
  await writeFile(temporary, JSON.stringify({ visitorStatistics: settings.visitorStatistics }) + '\n', { mode: 0o600 })
  await rename(temporary, path)
  return { visitorStatistics: settings.visitorStatistics }
}

/** Environment for the website build: always set, so the shell cannot override it. */
export const siteBuildEnv = settings =>
  ({ PUBLIC_VISITOR_STATISTICS: settings.visitorStatistics === true ? 'true' : '' })
