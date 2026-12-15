import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, utimesSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  listSessions, openSessions, readGroups, setLauncherForTests, validateGroups, writeGroups, konsoleArgs, tabsFileText,
} from '../local-service/claudeSessions.mjs'

const A = '11111111-1111-4111-8111-111111111111'
const B = '22222222-2222-4222-8222-222222222222'
const C = '33333333-3333-4333-8333-333333333333'
const D = '44444444-4444-4444-8444-444444444444'

function line(o) { return JSON.stringify(o) + '\n' }

function fixture() {
  const home = mkdtempSync(join(tmpdir(), 'babuni-claude-sessions-'))
  const claude = join(home, '.claude')
  const projects = join(claude, 'projects')
  const work = join(home, 'Projects', 'alpha')
  const beta = join(home, 'Projects', 'beta; odd')
  mkdirSync(work, {recursive: true})
  mkdirSync(beta, {recursive: true})
  mkdirSync(join(projects, '-alpha'), {recursive: true})
  mkdirSync(join(claude, 'sessions'), {recursive: true})
  const bin = join(home, 'bin')
  mkdirSync(bin)
  for (const name of ['konsole', 'claude']) { writeFileSync(join(bin, name), '#!/bin/sh\n'); chmodSync(join(bin, name), 0o755) }
  writeFileSync(join(projects, '-alpha', A + '.jsonl'),
    line({type: 'mode', sessionId: A}) + line({type: 'user', cwd: work, message: {}}) +
    line({type: 'ai-title', aiTitle: 'Old title'}) + line({type: 'ai-title', aiTitle: 'Fix the\nquest log'}) +
    line({type: 'custom-title', customTitle: 'boss'}) + line({type: 'last-prompt', lastPrompt: 'Please check'}))
  writeFileSync(join(projects, '-alpha', B + '.jsonl'), line({type: 'user', cwd: work}) + line({type: 'ai-title', aiTitle: 'Second'}))
  writeFileSync(join(projects, '-alpha', C + '.jsonl'), line({type: 'user', cwd: join(home, 'Projects', 'gone')}))
  writeFileSync(join(projects, '-alpha', D + '.jsonl'), line({type: 'user', cwd: beta}))
  writeFileSync(join(projects, '-alpha', 'not-a-session.jsonl'), line({type: 'user', cwd: work}))
  const old = new Date(Date.now() - 27 * 86400000)
  utimesSync(join(projects, '-alpha', B + '.jsonl'), old, old)
  const env = {HOME: home, PATH: bin, XDG_CONFIG_HOME: join(home, '.config'), XDG_RUNTIME_DIR: home}
  return {home, claude, work, env, done: () => rmSync(home, {recursive: true, force: true})}
}

test('lists saved sessions with name, title, folder, expiry and open state', async () => {
  const f = fixture()
  // A process whose command line names claude stands in for a running session.
  const runner = spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)', 'claude'], {stdio: 'ignore'})
  try {
    writeFileSync(join(f.claude, 'sessions', runner.pid + '.json'), JSON.stringify({pid: runner.pid, sessionId: A, name: 'boss', status: 'idle'}))
    writeFileSync(join(f.claude, 'sessions', '999999.json'), JSON.stringify({pid: 999999, sessionId: B}))
    const {sessions, cleanupDays} = await listSessions(f.env)
    assert.equal(cleanupDays, 30)
    assert.deepEqual(sessions.map(s => s.id).sort(), [A, B, C, D])
    const a = sessions.find(s => s.id === A)
    assert.equal(a.name, 'boss')
    assert.equal(a.title, 'Fix the quest log')
    assert.equal(a.lastPrompt, 'Please check')
    assert.equal(a.cwd, f.work)
    assert.equal(a.project, 'alpha')
    assert.equal(a.open, true)
    assert.equal(a.status, 'idle')
    const b = sessions.find(s => s.id === B)
    assert.equal(b.open, false, 'a dead pid is not open')
    assert.ok(Date.parse(b.expiresAt) - Date.now() < 4 * 86400000)
    assert.equal(sessions[sessions.length - 1].id, B, 'oldest last')
  } finally { runner.kill(); f.done() }
})

test('groups are validated and stored privately', async () => {
  const f = fixture()
  try {
    assert.deepEqual(await readGroups(f.env), [])
    assert.throws(() => validateGroups([{id: 'g1', name: '', sessions: []}]), /GROUP_NAME_INVALID/)
    assert.throws(() => validateGroups([{id: 'g1', name: 'x', sessions: ['rm -rf /']}]), /GROUP_SESSIONS_INVALID/)
    assert.throws(() => validateGroups([{id: 'g1', name: 'x', sessions: [A, A]}]), /GROUP_SESSIONS_INVALID/)
    assert.throws(() => validateGroups([{id: 'g1', name: 'x', sessions: []}, {id: 'g1', name: 'y', sessions: []}]), /GROUPS_INVALID/)
    assert.throws(() => validateGroups([{id: '../x', name: 'x', sessions: []}]), /GROUPS_INVALID/)
    assert.throws(() => validateGroups({}), /GROUPS_INVALID/)
    const saved = await writeGroups([{id: 'g1', name: '  Team\n A ', sessions: [A, B], extra: true}], f.env)
    assert.deepEqual(saved, [{id: 'g1', name: 'Team A', sessions: [A, B]}])
    assert.deepEqual(await readGroups(f.env), saved)
    const file = join(f.home, '.config', 'babuni-admin', 'session-groups.json')
    assert.equal(statSync(file).mode & 0o777, 0o600)
    writeFileSync(file, '{broken')
    await assert.rejects(readGroups(f.env), /GROUPS_FILE_INVALID/)
  } finally { f.done() }
})

test('opening runs only the fixed tab script in each session folder and skips what cannot open', async () => {
  const f = fixture()
  const calls = []
  setLauncherForTests((command, args) => {
    const fileIndex = args.indexOf('--tabs-from-file')
    calls.push({command, args, tabs: fileIndex >= 0 ? readFileSync(args[fileIndex + 1], 'utf8') : null})
  })
  try {
    await assert.rejects(openSessions(['; rm -rf ~'], f.env), /SESSIONS_INVALID/)
    await assert.rejects(openSessions([], f.env), /SESSIONS_INVALID/)
    const missing = '55555555-5555-4555-8555-555555555555'
    const result = await openSessions([A, B, C, D, missing], f.env)
    assert.deepEqual(result.opened, [A, B])
    assert.deepEqual(result.skipped, [
      {id: C, reason: 'FOLDER_MISSING'}, {id: D, reason: 'FOLDER_MISSING'}, {id: missing, reason: 'NOT_FOUND'}])
    assert.equal(calls.length, 1)
    const {command, args, tabs} = calls[0]
    assert.equal(command, join(f.home, 'bin', 'konsole'))
    assert.match(args.join(' '), /^--separate --workdir \S+alpha -p LocalTabTitleFormat=alpha --tabs-from-file \S+ -e \S+claude-session-tab\.sh 2{8}-/)
    assert.match(tabs, /^title: boss;; workdir: \S+alpha;; command: \S+claude-session-tab\.sh 1{8}-1111-4111-8111-1{12}\n$/)

    calls.length = 0
    const single = await openSessions([B], f.env)
    assert.deepEqual(single.opened, [B])
    assert.ok(!calls[0].args.includes('--tabs-from-file'))
  } finally { setLauncherForTests(() => {}); f.done() }
})

test('a session that is already open is not opened twice', async () => {
  const f = fixture()
  const runner = spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)', 'claude'], {stdio: 'ignore'})
  const calls = []
  setLauncherForTests((command, args) => calls.push(args))
  try {
    writeFileSync(join(f.claude, 'sessions', runner.pid + '.json'), JSON.stringify({pid: runner.pid, sessionId: A}))
    const result = await openSessions([A], f.env)
    assert.deepEqual(result, {opened: [], skipped: [{id: A, reason: 'ALREADY_OPEN'}]})
    assert.equal(calls.length, 0)
  } finally { runner.kill(); setLauncherForTests(() => {}); f.done() }
})

test('konsole arguments put the last tab on -e and the rest in the file', () => {
  const tabs = [{id: A, cwd: '/home/x/a', title: 'one'}, {id: B, cwd: '/home/x/b', title: 'two'}]
  assert.deepEqual(konsoleArgs(tabs, '/s.sh', '/t'), ['--separate', '--workdir', '/home/x/b', '-p', 'LocalTabTitleFormat=two', '--tabs-from-file', '/t', '-e', '/s.sh', B])
  assert.equal(tabsFileText(tabs, '/s.sh'), `title: one;; workdir: /home/x/a;; command: /s.sh ${A}\n`)
})
