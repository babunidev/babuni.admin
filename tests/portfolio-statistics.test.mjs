import test from 'node:test'
import assert from 'node:assert/strict'
import { EventEmitter } from 'node:events'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import {
  REMOTE_STATISTICS_COMMAND, buildStatisticsSshArgs, validateReport, runStatisticsSsh, summarize,
  portfolioStatistics, resetStatisticsCache, readDailyJob, readNames,
} from '../local-service/portfolioStatistics.mjs'
import { readBuildSettings, writeBuildSettings, siteBuildEnv } from '../local-service/portfolioBuildSettings.mjs'

const SCRIPT = resolve('scripts/babuni-statistics-report.py')
const config = { host: 'example.test', sshUser: 'deploy-user', sshPort: 22, sshIdentityFile: '/home/x/.ssh/id' }

function fakeSsh({ stdout = [], stderr = '', code = 0 }) {
  const calls = []
  const start = (bin, argv, options) => {
    calls.push({ bin, argv, options })
    const child = new EventEmitter()
    child.stdout = new EventEmitter()
    child.stderr = new EventEmitter()
    child.kill = () => { queueMicrotask(() => child.emit('close', null, 'SIGKILL')) }
    queueMicrotask(() => {
      for (const chunk of stdout) child.stdout.emit('data', Buffer.from(chunk))
      if (stderr) child.stderr.emit('data', Buffer.from(stderr))
      child.emit('close', code, null)
    })
    return child
  }
  return { start, calls }
}

/** Runs the server report's report() against temporary paths, with the service state given. */
function runReport({ databases, nginx, site, service = 'active' }) {
  const program = [
    'import importlib.util, json, sys, datetime as dt',
    `spec = importlib.util.spec_from_file_location("r", ${JSON.stringify(SCRIPT)})`,
    'r = importlib.util.module_from_spec(spec); spec.loader.exec_module(r)',
    `now = dt.datetime(2026, 12, 14, 22, 30, tzinfo=dt.timezone.utc)`,
    `print(json.dumps(r.report(${JSON.stringify(databases)}, ${JSON.stringify(nginx)}, ${JSON.stringify(site)}, lambda: ${JSON.stringify(service)}, now)))`,
  ].join('\n')
  const out = spawnSync('python3', ['-I', '-c', program], { encoding: 'utf8' })
  assert.equal(out.status, 0, out.stderr)
  return JSON.parse(out.stdout)
}

function makeDb(path, rows) {
  const sql = ['CREATE TABLE counts (day TEXT NOT NULL, kind TEXT NOT NULL, project TEXT NOT NULL, module TEXT NOT NULL, count INTEGER NOT NULL, PRIMARY KEY(day,kind,project,module)) WITHOUT ROWID;',
    ...rows.map(r => `INSERT INTO counts VALUES (${r.map(v => typeof v === 'number' ? v : `'${v}'`).join(',')});`)].join('\n')
  const out = spawnSync('python3', ['-I', '-c', `import sqlite3,sys; c=sqlite3.connect(sys.argv[1]); c.executescript(sys.argv[2]); c.commit()`, path, sql], { encoding: 'utf8' })
  assert.equal(out.status, 0, out.stderr)
}

test('server report: aggregate rows only, read-only, with setup facts', () => {
  const root = mkdtempSync(join(tmpdir(), 'babuni-stats-'))
  const db = join(root, 'counts.sqlite3')
  makeDb(db, [
    ['2026-12-14', 'page', '', '', 5], ['2026-12-14', 'project', 'morkahja-rpg', '', 2],
    ['2026-12-13', 'reader', 'babuni-dev', 'concept', 1],
    ['2026-12-13', 'page', 'BAD ID', '', 9], // never leaves the server
  ])
  mkdirSync(join(root, 'sites-enabled')); mkdirSync(join(root, 'snippets'))
  writeFileSync(join(root, 'snippets', 'babuni-statistics.conf'), 'location = /_statistics/event { }')
  writeFileSync(join(root, 'sites-enabled', 'babuni.dev'), 'server { include snippets/babuni-statistics.conf; }')
  mkdirSync(join(root, 'site', '_astro'), { recursive: true })
  writeFileSync(join(root, 'site', '_astro', 'a.js'), 'fetch("/_statistics/event")')

  const report = runReport({ databases: [join(root, 'missing.sqlite3'), db],
    nginx: [join(root, 'sites-enabled'), join(root, 'snippets')], site: join(root, 'site') })
  assert.equal(report.today, '2026-12-14') // 22:30 UTC is still 23:30 on 14 December in Stockholm
  assert.equal(report.endpoint, true)
  assert.equal(report.siteSends, true)
  assert.equal(report.database, true)
  assert.deepEqual(report.rows, [
    ['2026-12-13', 'reader', 'babuni-dev', 'concept', 1],
    ['2026-12-14', 'page', '', '', 5], ['2026-12-14', 'project', 'morkahja-rpg', '', 2],
  ])
  assert.ok(validateReport(report))
})

test('server report: a missing database is reported and never created', () => {
  const root = mkdtempSync(join(tmpdir(), 'babuni-stats-'))
  const db = join(root, 'counts.sqlite3')
  const report = runReport({ databases: [db], nginx: [join(root, 'none')], site: join(root, 'no-site'), service: 'missing' })
  assert.equal(report.database, false)
  assert.equal(report.siteSends, null)
  assert.equal(report.endpoint, false)
  assert.deepEqual(report.rows, [])
  assert.equal(existsSync(db), false)
  // A snippet that no enabled site includes does not count as configured.
  mkdirSync(join(root, 'snippets')); mkdirSync(join(root, 'sites-enabled'))
  writeFileSync(join(root, 'snippets', 'babuni-statistics.conf'), 'location = /_statistics/event { }')
  writeFileSync(join(root, 'sites-enabled', 'babuni.dev'), 'server { }')
  assert.equal(runReport({ databases: [db], nginx: [join(root, 'sites-enabled'), join(root, 'snippets')], site: root }).endpoint, false)
})

test('server report refuses any argument other than --install with one login', () => {
  for (const args of [['--days', '30'], ['--install'], ['--install', 'bad login'], ['--install', 'a', 'b']]) {
    const out = spawnSync('python3', ['-I', SCRIPT, ...args], { encoding: 'utf8' })
    assert.equal(out.status, 2)
    assert.equal(out.stdout, '')
  }
  const source = readFileSync(SCRIPT, 'utf8')
  assert.match(source, /NOPASSWD: %s ""/) // the sudo rule forbids arguments
})

test('SSH runs exactly the fixed command over the deploy login', async () => {
  const args = buildStatisticsSshArgs(config)
  assert.equal(args.at(-1), REMOTE_STATISTICS_COMMAND)
  assert.equal(REMOTE_STATISTICS_COMMAND, 'sudo -n /usr/local/sbin/babuni-statistics-report')
  assert.ok(args.includes('StrictHostKeyChecking=yes'))
  const good = { version: 1, today: '2026-12-14', generatedAt: '2026-12-14T10:00:00Z', service: 'active',
    endpoint: true, siteSends: true, database: true, truncated: false, rows: [['2026-12-14', 'page', '', '', 3]] }
  const ssh = fakeSsh({ stdout: [JSON.stringify(good).slice(0, 20), JSON.stringify(good).slice(20)] })
  const result = await runStatisticsSsh(config, { start: ssh.start })
  assert.equal(result.ok, true)
  assert.equal(result.report.rows[0][4], 3)
  assert.equal(ssh.calls[0].options.shell, false)
  assert.equal(ssh.calls[0].options.env.SSH_ASKPASS, '/bin/false')
})

test('SSH failures map to fixed codes', async () => {
  const cases = [
    [{ code: 1, stderr: 'sudo: a password is required' }, 'STATISTICS_NOT_SET_UP'],
    [{ code: 255, stderr: 'Permission denied (publickey).' }, 'SSH_AUTH_REJECTED'],
    [{ code: 1, stderr: 'Traceback' }, 'STATISTICS_REPORT_FAILED'],
    [{ stdout: ['not json'] }, 'STATISTICS_INVALID_RESPONSE'],
    [{ stdout: ['x'.repeat(50)] }, 'STATISTICS_INVALID_RESPONSE'],
  ]
  for (const [answer, code] of cases) {
    const result = await runStatisticsSsh(config, { start: fakeSsh(answer).start, limit: 40 })
    assert.deepEqual(result, { ok: false, code })
  }
})

test('report validation rejects anything outside the aggregate shape', () => {
  const base = { version: 1, today: '2026-12-14', generatedAt: '2026-12-14T10:00:00Z', service: 'active',
    endpoint: true, siteSends: null, database: true, truncated: false, rows: [] }
  assert.ok(validateReport(base))
  for (const rows of [[['2026-12-14', 'visit', '', '', 1]], [['2026-12-14', 'page', '../x', '', 1]],
    [['2026-12-14', 'page', '', '', -1]], [['2026-12-14', 'page', '', '', 1, '203.0.113.9']], [['14.12.2026', 'page', '', '', 1]]]) {
    assert.equal(validateReport({ ...base, rows }), null)
  }
  assert.equal(validateReport({ ...base, version: 2 }), null)
  assert.equal(validateReport({ ...base, service: 'rm -rf' }), null)
  const extra = validateReport({ ...base, ip: '203.0.113.9' })
  assert.equal('ip' in extra, false)
})

const sample = {
  today: '2026-12-14',
  rows: [
    ['2026-12-01', 'page', '', '', 4],
    ['2026-12-10', 'page', '', '', 2], ['2026-12-10', 'project', 'morkahja-rpg', '', 3],
    ['2026-12-13', 'section', 'babuni-dev', 'concept', 2], ['2026-12-13', 'about', '', '', 1],
    ['2026-12-14', 'page', '', '', 7], ['2026-12-14', 'project', 'babuni-dev', '', 1],
    ['2026-12-14', 'project', 'morkahja-rpg', '', 1], ['2026-12-14', 'reader', 'babuni-dev', 'concept', 4],
  ],
}
const names = { projects: new Map([['babuni-dev', 'Babuni.dev']]), modules: new Map([['babuni-dev/concept', 'Concept']]) }

test('summaries: headline, ranges, names and a chart that starts when counting started', () => {
  const week = summarize(sample, '7d', names)
  assert.deepEqual(week.headline, { today: 7, last7: 9, last30: 13, allTime: 13 })
  assert.equal(week.from, '2026-12-08')
  assert.equal(week.pageViews, 9)
  assert.equal(week.about, 1)
  assert.equal(week.daily.length, 7)
  assert.deepEqual(week.daily.at(-1), { day: '2026-12-14', pageViews: 7 })
  assert.deepEqual(week.projects.map(p => [p.label, p.count]), [['morkahja-rpg', 4], ['Babuni.dev', 1]])
  assert.deepEqual(week.sections[0], { project: 'babuni-dev', module: 'concept', label: 'Concept', projectLabel: 'Babuni.dev', count: 2 })
  assert.equal(week.readers[0].count, 4)

  const today = summarize(sample, 'today', names)
  assert.equal(today.pageViews, 7)
  assert.equal(today.about, 0)

  const year = summarize(sample, '365d', names)
  assert.equal(year.from, '2026-12-01') // not a year of empty days before counting began
  assert.equal(year.daily.length, 14)
  assert.equal(summarize(sample, 'all', names).pageViews, 13)

  const none = summarize({ today: '2026-12-14', rows: [] }, '30d')
  assert.equal(none.firstDay, null)
  assert.deepEqual(none.daily, [])
  assert.throws(() => summarize(sample, '1000d'), /RANGE_INVALID/)
})

test('service: caches one read, refreshes on request, refuses unknown ranges', async () => {
  resetStatisticsCache()
  let reads = 0
  let clock = 1_000_000
  const report = { today: '2026-12-14', generatedAt: '2026-12-14T10:00:00Z', service: 'active', endpoint: true,
    siteSends: false, database: true, truncated: false, rows: sample.rows }
  const deps = {
    now: () => clock,
    readBuild: async () => ({ visitorStatistics: false }), readDailyJob: async () => 'without-statistics',
    readNames: async () => names, deployTarget: async () => ({ ok: true, config }),
    run: async () => { reads++; return { ok: true, report } },
  }
  const first = await portfolioStatistics({}, { range: '30d' }, deps)
  assert.equal(first.ok, true)
  assert.equal(first.server.siteSends, false)
  assert.equal(first.dailyJob, 'without-statistics')
  assert.equal('rows' in first, false)
  await portfolioStatistics({}, { range: '7d' }, deps)
  assert.equal(reads, 1)
  await portfolioStatistics({}, { range: '7d', refresh: true }, deps)
  assert.equal(reads, 2)
  clock += 6 * 60 * 1000
  await portfolioStatistics({}, { range: '7d' }, deps)
  assert.equal(reads, 3)
  assert.deepEqual(await portfolioStatistics({}, { range: '; ls' }, deps), { ok: false, error: 'RANGE_INVALID' })

  resetStatisticsCache()
  const failed = await portfolioStatistics({}, { range: '30d' }, { ...deps, deployTarget: async () => ({ ok: false, code: 'ADMIN_CONNECTION_MISSING' }) })
  assert.equal(failed.ok, false)
  assert.equal(failed.error, 'ADMIN_CONNECTION_MISSING')
  assert.deepEqual(failed.build, { visitorStatistics: false })
})

test('build setting: off by default, saved, always passed to the website build', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'babuni-build-'))
  const env = { BABUNI_PORTFOLIO_BUILD_SETTINGS: join(dir, 'portfolio-build.json') }
  assert.deepEqual(await readBuildSettings(env), { visitorStatistics: false })
  assert.deepEqual(siteBuildEnv(await readBuildSettings(env)), { PUBLIC_VISITOR_STATISTICS: '' })
  await writeBuildSettings({ visitorStatistics: true }, env)
  assert.deepEqual(await readBuildSettings(env), { visitorStatistics: true })
  assert.deepEqual(siteBuildEnv(await readBuildSettings(env)), { PUBLIC_VISITOR_STATISTICS: 'true' })
  await assert.rejects(writeBuildSettings({ visitorStatistics: 'yes' }, env), /SETTING_INVALID/)
  writeFileSync(env.BABUNI_PORTFOLIO_BUILD_SETTINGS, '{"visitorStatistics":"true"}')
  assert.deepEqual(await readBuildSettings(env), { visitorStatistics: false })
})

test('checkout facts: daily GitHub job and public names', async () => {
  const checkout = mkdtempSync(join(tmpdir(), 'babuni-checkout-'))
  assert.equal(await readDailyJob(checkout), 'none')
  mkdirSync(join(checkout, '.github', 'workflows'), { recursive: true })
  const job = join(checkout, '.github', 'workflows', 'daily-publish.yml')
  writeFileSync(job, "on:\n  schedule:\n    - cron: '17 4 * * *'\njobs: {}\n")
  assert.equal(await readDailyJob(checkout), 'without-statistics')
  writeFileSync(job, "on:\n  schedule:\n    - cron: '17 4 * * *'\nenv:\n  PUBLIC_VISITOR_STATISTICS: 'true'\n")
  assert.equal(await readDailyJob(checkout), 'with-statistics')

  mkdirSync(join(checkout, 'src', 'lib'), { recursive: true }); mkdirSync(join(checkout, 'src', 'content'), { recursive: true })
  writeFileSync(join(checkout, 'src', 'lib', 'demo-projects.ts'), 'export const p = [{"id": "babuni-dev", "name": "Babuni.dev"}]')
  writeFileSync(join(checkout, 'src', 'content', 'project-modules.json'), JSON.stringify({ 'babuni-dev': [{ id: 'concept', title: 'Concept' }] }))
  const found = await readNames(checkout)
  assert.equal(found.projects.get('babuni-dev'), 'Babuni.dev')
  assert.equal(found.modules.get('babuni-dev/concept'), 'Concept')
})
