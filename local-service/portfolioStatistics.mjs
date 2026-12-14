import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { buildContentSshArgs } from './morkahjaContentRunner.mjs'
import { portfolioDeployTarget, portfolioSshEnvironment } from './babuniDevConnections.mjs'
import { checkoutPath } from './portfolioDocuments.mjs'
import { parseTiles } from './projectOverview.mjs'
import { readBuildSettings } from './portfolioBuildSettings.mjs'
import { classifySshExitDiagnostic } from './sshTunnel.mjs'

// babuni.dev visitor statistics, read over the website deploy login. The
// server runs one fixed command, installed by Babuni with
// `scripts/babuni-statistics-report.py --install`, that takes no arguments and
// prints aggregate daily counts only. Nothing from HTTP reaches the remote
// command line; the browser can only pick one of the fixed ranges below.
export const REMOTE_STATISTICS_COMMAND = 'sudo -n /usr/local/sbin/babuni-statistics-report'
export const RANGES = { today: 1, '7d': 7, '30d': 30, '90d': 90, '365d': 365, all: null }
const MAX_REPORT = 16 * 1024 * 1024
const TIMEOUT = 60 * 1000
const CACHE_MS = 5 * 60 * 1000
const KINDS = new Set(['page', 'project', 'section', 'reader', 'about'])
const SERVICE = new Set(['active', 'activating', 'inactive', 'failed', 'deactivating', 'missing', 'unknown'])
const ID = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/
const DAY = /^\d{4}-\d{2}-\d{2}$/
const TILES = 'src/lib/demo-projects.ts'
const MODULES = 'src/content/project-modules.json'
const DAILY_JOB = '.github/workflows/daily-publish.yml'

export function buildStatisticsSshArgs(config) {
  const args = buildContentSshArgs(config)
  return [...args.slice(0, -1), REMOTE_STATISTICS_COMMAND]
}

/** The server's answer, checked field by field; null if anything is off. */
export function validateReport(value) {
  if (!value || typeof value !== 'object' || value.version !== 1) return null
  if (!DAY.test(value.today) || typeof value.generatedAt !== 'string' || Number.isNaN(Date.parse(value.generatedAt))) return null
  if (!SERVICE.has(value.service) || typeof value.endpoint !== 'boolean') return null
  if (value.siteSends !== null && typeof value.siteSends !== 'boolean') return null
  if (![true, false, 'unreadable'].includes(value.database) || typeof value.truncated !== 'boolean') return null
  if (!Array.isArray(value.rows)) return null
  for (const row of value.rows) {
    if (!Array.isArray(row) || row.length !== 5) return null
    const [day, kind, project, module, count] = row
    if (!DAY.test(day) || !KINDS.has(kind) || typeof project !== 'string' || typeof module !== 'string' ||
        !ID.test(project) || !ID.test(module) || !Number.isSafeInteger(count) || count < 0) return null
  }
  return {
    today: value.today, generatedAt: value.generatedAt, service: value.service, endpoint: value.endpoint,
    siteSends: value.siteSends, database: value.database, truncated: value.truncated, rows: value.rows,
  }
}

export function runStatisticsSsh(config, { start = spawn, limit = MAX_REPORT, timeout = TIMEOUT } = {}) {
  return new Promise(resolve => {
    const child = start('ssh', buildStatisticsSshArgs(config), {
      shell: false, stdio: ['ignore', 'pipe', 'pipe'], env: portfolioSshEnvironment(),
    })
    const chunks = []
    let received = 0, stderr = '', finished = false, timedOut = false, overflow = false
    const timer = setTimeout(() => { timedOut = true; child.kill('SIGKILL') }, timeout)
    const done = result => { if (finished) return; finished = true; clearTimeout(timer); resolve(result) }
    child.on('error', () => done({ ok: false, code: 'STATISTICS_SSH_UNAVAILABLE' }))
    child.stdout?.on('data', chunk => {
      received += chunk.length
      if (received > limit) { overflow = true; child.kill('SIGKILL'); return }
      chunks.push(chunk)
    })
    // Kept in memory only to pick one fixed error code; never returned or logged.
    child.stderr?.on('data', chunk => { if (stderr.length < 4096) stderr += chunk.toString('utf8') })
    child.on('close', (code, signal) => {
      if (timedOut) return done({ ok: false, code: 'STATISTICS_TIMEOUT' })
      if (overflow) return done({ ok: false, code: 'STATISTICS_INVALID_RESPONSE' })
      if (code !== 0 || signal) {
        if (/sudo:|babuni-statistics-report: (?:not found|No such file)/i.test(stderr))
          return done({ ok: false, code: 'STATISTICS_NOT_SET_UP' })
        if (code === 255) return done({ ok: false, code: classifySshExitDiagnostic(stderr) })
        return done({ ok: false, code: 'STATISTICS_REPORT_FAILED' })
      }
      let parsed
      try { parsed = validateReport(JSON.parse(Buffer.concat(chunks).toString('utf8'))) } catch { parsed = null }
      done(parsed ? { ok: true, report: parsed } : { ok: false, code: 'STATISTICS_INVALID_RESPONSE' })
    })
  })
}

/** Public names for project and module ids, from the babuni.dev checkout; ids if it cannot be read. */
export async function readNames(checkout = checkoutPath()) {
  const projects = new Map(), modules = new Map()
  try {
    for (const [id, tile] of parseTiles(await readFile(join(checkout, TILES), 'utf8'))) {
      if (tile.name) projects.set(id, tile.name)
    }
  } catch { /* ids only */ }
  try {
    const catalog = JSON.parse(await readFile(join(checkout, MODULES), 'utf8'))
    for (const [project, list] of Object.entries(catalog ?? {})) {
      if (!Array.isArray(list)) continue
      for (const m of list) {
        if (typeof m?.id === 'string' && typeof m?.title === 'string') modules.set(project + '/' + m.id, m.title)
      }
    }
  } catch { /* ids only */ }
  return { projects, modules }
}

/** Whether the scheduled GitHub publish in the checkout builds with statistics on. */
export async function readDailyJob(checkout = checkoutPath()) {
  let text
  try { text = await readFile(join(checkout, DAILY_JOB), 'utf8') } catch { return 'none' }
  if (!/^\s*schedule\s*:/m.test(text)) return 'none'
  return /PUBLIC_VISITOR_STATISTICS\s*:\s*['"]?true\b/.test(text) ? 'with-statistics' : 'without-statistics'
}

const addDays = (day, n) => {
  const d = new Date(day + 'T00:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

function ranked(map, limit = 50) {
  return [...map.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, limit)
}

/** Figures for one fixed range. Days are the server's Stockholm calendar days. */
export function summarize(report, range, names = { projects: new Map(), modules: new Map() }) {
  if (!Object.hasOwn(RANGES, range)) throw new Error('RANGE_INVALID')
  const { today, rows } = report
  const days = rows.map(r => r[0])
  const firstDay = days.length ? days.reduce((a, b) => (a < b ? a : b)) : null
  const lastDay = days.length ? days.reduce((a, b) => (a > b ? a : b)) : null
  const span = RANGES[range]
  const from = span === null ? firstDay : addDays(today, -(span - 1))
  const pagesSince = start => rows.reduce((n, r) => n + (r[1] === 'page' && r[0] >= start && r[0] <= today ? r[4] : 0), 0)
  const headline = {
    today: pagesSince(today), last7: pagesSince(addDays(today, -6)), last30: pagesSince(addDays(today, -29)),
    allTime: rows.reduce((n, r) => n + (r[1] === 'page' ? r[4] : 0), 0),
  }
  const projectName = id => names.projects.get(id) ?? id
  const moduleName = (p, m) => names.modules.get(p + '/' + m) ?? m
  const daily = new Map(), projects = new Map(), sections = new Map(), readers = new Map()
  let pageViews = 0, about = 0
  for (const [day, kind, project, module, count] of rows) {
    if (from === null || day < from || day > today) continue
    if (kind === 'page') { pageViews += count; daily.set(day, (daily.get(day) ?? 0) + count) }
    else if (kind === 'about') about += count
    else if (kind === 'project') {
      const e = projects.get(project) ?? { project, label: projectName(project), count: 0 }
      e.count += count; projects.set(project, e)
    } else {
      const target = kind === 'section' ? sections : readers
      const key = project + '/' + module
      const e = target.get(key) ?? { project, module, label: moduleName(project, module), projectLabel: projectName(project), count: 0 }
      e.count += count; target.set(key, e)
    }
  }
  // The chart starts on the first day anything was counted: days before it are
  // "not collecting", not zero visits.
  const series = []
  if (from !== null && firstDay !== null) {
    for (let day = from < firstDay ? firstDay : from; day <= today && series.length < 4000; day = addDays(day, 1)) {
      series.push({ day, pageViews: daily.get(day) ?? 0 })
    }
  }
  return {
    range, from: from !== null && firstDay !== null && from < firstDay ? firstDay : from, to: today,
    firstDay, lastDay, headline, pageViews, about, daily: series,
    projects: ranked(projects), sections: ranked(sections), readers: ranked(readers),
  }
}

let cached = null
let active = false
export const isStatisticsActive = () => active
/** Test hook. */
export function resetStatisticsCache() { cached = null }

/** Reads the report (or the last one, if fresh and no refresh was asked) and summarizes one range. */
export async function portfolioStatistics(adminProfile, { range = '30d', refresh = false } = {}, deps = {}) {
  if (!Object.hasOwn(RANGES, range)) return { ok: false, error: 'RANGE_INVALID' }
  const now = (deps.now || Date.now)()
  const [build, dailyJob, names] = await Promise.all([
    (deps.readBuild || readBuildSettings)(), (deps.readDailyJob || readDailyJob)(), (deps.readNames || readNames)(),
  ])
  const local = { build, dailyJob }
  if (refresh || !cached || now - cached.at > CACHE_MS) {
    if (active) return { ok: false, error: 'STATISTICS_BUSY', ...local }
    active = true
    try {
      const target = await (deps.deployTarget || portfolioDeployTarget)(adminProfile, deps)
      if (!target.ok) return { ok: false, error: target.code, ...local }
      const result = await (deps.run || runStatisticsSsh)(target.config)
      if (!result.ok) return { ok: false, error: result.code, ...local }
      cached = { at: now, report: result.report }
    } catch { return { ok: false, error: 'STATISTICS_FAILED', ...local } }
    finally { active = false }
  }
  const { report } = cached
  return {
    ok: true, ...local, fetchedAt: new Date(cached.at).toISOString(),
    server: {
      generatedAt: report.generatedAt, service: report.service, endpoint: report.endpoint,
      siteSends: report.siteSends, database: report.database, truncated: report.truncated,
    },
    ...summarize(report, range, names),
  }
}
