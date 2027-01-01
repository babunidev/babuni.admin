import {childEnvironment} from './childEnvironment.mjs'
import { spawn } from 'node:child_process'
import { accessSync, constants } from 'node:fs'
import { mkdir, mkdtemp, open, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { dirname, join, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

// Claude Code session groups. The admin lists the sessions Claude Code saved
// on this PC (~/.claude/projects/*/<id>.jsonl), keeps named groups of them in
// ~/.config/babuni-admin/session-groups.json, and opens a group as Konsole
// tabs. Each tab runs only scripts/claude-session-tab.sh <session id> in the
// session's own project folder; that script runs `claude --resume <id>` and
// leaves a shell open afterwards. Nothing typed in the browser becomes a
// command: ids must be listed transcripts, folders come from the transcript
// and must be existing folders inside the home directory.

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const GROUP_ID = /^[A-Za-z0-9-]{1,40}$/
export const LIMITS = {groups: 40, perGroup: 12, name: 60}
const HEAD = 256 * 1024
const TAIL = 512 * 1024

export function paths(env = process.env) {
  const home = env.HOME || homedir()
  const claude = env.BABUNI_CLAUDE_DIR || join(home, '.claude')
  return {
    home, claude,
    projects: join(claude, 'projects'),
    running: join(claude, 'sessions'),
    settings: join(claude, 'settings.json'),
    groups: env.BABUNI_SESSION_GROUPS_FILE ||
      join(env.XDG_CONFIG_HOME || join(home, '.config'), 'babuni-admin', 'session-groups.json'),
    tabScript: join(ROOT, 'scripts', 'claude-session-tab.sh'),
  }
}

async function readSlice(file, start, length) {
  const handle = await open(file, 'r')
  try {
    const buffer = Buffer.alloc(length)
    const {bytesRead} = await handle.read(buffer, 0, length, start)
    return buffer.subarray(0, bytesRead).toString('utf8')
  } finally { await handle.close() }
}

function records(text) {
  const out = []
  for (const line of text.split('\n')) {
    if (!line.startsWith('{')) continue
    try { out.push(JSON.parse(line)) } catch { /* partial line at a slice edge */ }
  }
  return out
}

const clean = (value, max) => typeof value === 'string'
  ? value.replace(/[\u0000-\u001f\u007f]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max) : ''

/** Facts about one transcript: its folder, title and last prompt. Cached by size and time. */
const cache = new Map()
export async function describeTranscript(file, info) {
  const key = file + ':' + info.size + ':' + info.mtimeMs
  if (cache.has(key)) return cache.get(key)
  const head = records(await readSlice(file, 0, Math.min(HEAD, info.size)))
  const tail = info.size > HEAD ? records(await readSlice(file, info.size - TAIL > 0 ? info.size - TAIL : 0, TAIL)) : head
  const cwd = head.find(r => typeof r.cwd === 'string')?.cwd ?? tail.find(r => typeof r.cwd === 'string')?.cwd ?? null
  const last = (type, field) => [...tail].reverse().find(r => r.type === type && typeof r[field] === 'string')?.[field]
  const customTitle = last('custom-title', 'customTitle') || last('agent-name', 'agentName')
  const aiTitle = last('ai-title', 'aiTitle')
  const facts = {cwd, name: clean(customTitle, 80) || null, title: clean(aiTitle, 120) || null,
    lastPrompt: clean(last('last-prompt', 'lastPrompt'), 160) || null}
  for (const old of cache.keys()) if (old.startsWith(file + ':')) cache.delete(old)
  cache.set(key, facts)
  return facts
}

async function cleanupDays(settingsFile) {
  try {
    const days = JSON.parse(await readFile(settingsFile, 'utf8')).cleanupPeriodDays
    return Number.isFinite(days) && days >= 0 ? days : 30
  } catch { return 30 }
}

/** Sessions Claude Code reports as running, keyed by session id. */
export async function runningSessions(dir) {
  const running = new Map()
  for (const entry of await readdir(dir).catch(() => [])) {
    if (!/^\d+\.json$/.test(entry)) continue
    try {
      const info = JSON.parse(await readFile(join(dir, entry), 'utf8'))
      if (!Number.isInteger(info.pid) || !ID.test(info.sessionId ?? '')) continue
      const cmdline = await readFile(`/proc/${info.pid}/cmdline`, 'utf8').catch(() => '')
      if (!/claude/i.test(cmdline)) continue
      running.set(info.sessionId, {pid: info.pid, name: clean(info.name, 80) || null,
        status: clean(info.status, 20) || null})
    } catch { /* unreadable or half-written */ }
  }
  return running
}

export async function listSessions(env = process.env) {
  const p = paths(env)
  const days = await cleanupDays(p.settings)
  const running = await runningSessions(p.running)
  const sessions = []
  for (const folder of await readdir(p.projects).catch(() => [])) {
    const dir = join(p.projects, folder)
    for (const entry of await readdir(dir).catch(() => [])) {
      const id = entry.replace(/\.jsonl$/, '')
      if (!entry.endsWith('.jsonl') || !ID.test(id)) continue
      const file = join(dir, entry)
      const info = await stat(file).catch(() => null)
      if (!info?.isFile()) continue
      const facts = await describeTranscript(file, info).catch(() => null)
      if (!facts?.cwd) continue
      const live = running.get(id)
      sessions.push({id, ...facts, name: live?.name || facts.name,
        project: facts.cwd.split('/').filter(Boolean).pop() || facts.cwd,
        updatedAt: new Date(info.mtimeMs).toISOString(),
        expiresAt: days > 0 ? new Date(info.mtimeMs + days * 86400000).toISOString() : null,
        open: Boolean(live), status: live?.status ?? null})
    }
  }
  sessions.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  return {sessions, cleanupDays: days}
}

export function validateGroups(value) {
  if (!Array.isArray(value) || value.length > LIMITS.groups) throw new Error('GROUPS_INVALID')
  const ids = new Set()
  return value.map(group => {
    if (!group || typeof group !== 'object' || !GROUP_ID.test(group.id ?? '') || ids.has(group.id)) throw new Error('GROUPS_INVALID')
    ids.add(group.id)
    const name = clean(group.name, LIMITS.name + 1)
    if (!name || name.length > LIMITS.name) throw new Error('GROUP_NAME_INVALID')
    const sessions = group.sessions
    if (!Array.isArray(sessions) || sessions.length > LIMITS.perGroup ||
      !sessions.every(id => typeof id === 'string' && ID.test(id)) || new Set(sessions).size !== sessions.length) {
      throw new Error('GROUP_SESSIONS_INVALID')
    }
    return {id: group.id, name, sessions: [...sessions]}
  })
}

export async function readGroups(env = process.env) {
  try {
    const data = JSON.parse(await readFile(paths(env).groups, 'utf8'))
    return validateGroups(data.groups)
  } catch (error) {
    if (error.code === 'ENOENT') return []
    throw new Error('GROUPS_FILE_INVALID')
  }
}

export async function writeGroups(groups, env = process.env) {
  const valid = validateGroups(groups)
  const file = paths(env).groups
  await mkdir(dirname(file), {recursive: true, mode: 0o700})
  const temp = file + '.tmp'
  await writeFile(temp, JSON.stringify({version: 1, groups: valid}, null, 2) + '\n', {mode: 0o600})
  await rename(temp, file)
  return valid
}

function findProgram(name, env) {
  const home = env.HOME || homedir()
  const dirs = [...(env.PATH || '').split(':'), join(home, '.local', 'bin'), '/usr/local/bin', '/usr/bin']
  for (const dir of dirs.filter(d => d.startsWith('/'))) {
    try { accessSync(join(dir, name), constants.X_OK); return join(dir, name) } catch { /* next */ }
  }
  return null
}

export function tools(env = process.env) {
  return {konsole: findProgram('konsole', env), claude: findProgram('claude', env)}
}

/** Konsole arguments for these tabs: all but the last from a tabs file, the last with -e. */
export function konsoleArgs(tabs, tabScript, tabsFile) {
  const last = tabs[tabs.length - 1]
  // Tabs from the file carry their title there; the last tab gets it as a profile setting.
  const args = ['--separate', '--workdir', last.cwd, '-p', `LocalTabTitleFormat=${last.title}`]
  if (tabs.length > 1) args.push('--tabs-from-file', tabsFile)
  args.push('-e', tabScript, last.id)
  return args
}
export function tabsFileText(tabs, tabScript) {
  return tabs.slice(0, -1).map(tab => `title: ${tab.title};; workdir: ${tab.cwd};; command: ${tabScript} ${tab.id}`).join('\n') + '\n'
}
const tabTitle = session => clean(session.name || session.project || session.id.slice(0, 8), 40)
  .replace(/[^\p{L}\p{N} ._-]/gu, '') || session.id.slice(0, 8)

let launcher = (command, args) => {
  const child = spawn(command, args, {detached: true, stdio: 'ignore', shell: false, env: childEnvironment()})
  child.on('error', () => {})
  child.unref()
}
export function setLauncherForTests(fn) { launcher = fn }

/**
 * Opens sessions in one Konsole window. Sessions that are already open are
 * skipped (two windows writing one transcript would tangle it), as are ones
 * whose transcript or folder is gone.
 */
export async function openSessions(ids, env = process.env) {
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > LIMITS.perGroup ||
    !ids.every(id => typeof id === 'string' && ID.test(id))) throw new Error('SESSIONS_INVALID')
  const p = paths(env)
  const {konsole, claude} = tools(env)
  if (!konsole) throw new Error('KONSOLE_MISSING')
  if (!claude) throw new Error('CLAUDE_MISSING')
  const {sessions} = await listSessions(env)
  const byId = new Map(sessions.map(s => [s.id, s]))
  const home = resolve(p.home)
  const tabs = [], skipped = []
  for (const id of [...new Set(ids)]) {
    const session = byId.get(id)
    if (!session) { skipped.push({id, reason: 'NOT_FOUND'}); continue }
    if (session.open) { skipped.push({id, reason: 'ALREADY_OPEN'}); continue }
    const cwd = resolve(session.cwd)
    const info = await stat(cwd).catch(() => null)
    if (!info?.isDirectory() || !cwd.startsWith(home + sep) || /[;\r\n]/.test(cwd)) {
      skipped.push({id, reason: 'FOLDER_MISSING'}); continue
    }
    tabs.push({id, cwd, title: tabTitle(session)})
  }
  if (tabs.length === 0) return {opened: [], skipped}
  let dir = null
  let tabsFile = null
  if (tabs.length > 1) {
    dir = await mkdtemp(join(env.XDG_RUNTIME_DIR || tmpdir(), 'babuni-sessions-'))
    tabsFile = join(dir, 'tabs')
    await writeFile(tabsFile, tabsFileText(tabs, p.tabScript), {mode: 0o600})
  }
  launcher(konsole, konsoleArgs(tabs, p.tabScript, tabsFile))
  // Konsole reads the tabs file as it starts; remove it shortly after.
  if (dir) setTimeout(() => { rm(dir, {recursive: true, force: true}).catch(() => {}) }, 15000).unref()
  return {opened: tabs.map(t => t.id), skipped}
}
