#!/usr/bin/env node
// Runs one of the fixed server scripts over the administrator's SSH login:
//
//   node scripts/server-setup.mjs <task> [--print] [--password-stdin]
//
// The address, login, key path and pinned host key come from the private
// ~/.config/babuni-admin/morkahja-moderation.json and ssh_known_hosts (shape:
// config/morkahja-moderation.example.json). Each run uploads the script into a
// fresh folder only that login can open, starts it with `python3 -I`, so Python
// loads modules from the system alone, and removes the folder afterwards.
// --print shows the SSH command without connecting. --password-stdin takes the
// sudo password from standard input instead of asking in the terminal.
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { childEnvironment } from '../local-service/childEnvironment.mjs'
import { readMorkahjaModerationConfig } from '../local-service/morkahjaModerationConfig.mjs'
import { sshKnownHostsPath } from '../local-service/sshHostPreflight.mjs'
import { readWebsiteDeployConfig } from '../local-service/websiteDeployConfig.mjs'

/** The first file is run; any other is placed next to it. */
export const TASKS = {
  'statistics-report': { files: ['babuni-statistics-report.py'], sudo: true, deployLogin: true },
  'db-backup': { files: ['morkahja-db-backup-setup.py'], sudo: true },
  'image-uploads': { files: ['morkahja-image-uploads-setup.py'], sudo: true },
  'restore-skills': { files: ['morkahja-restore-skills-setup.py', 'morkahja-restore-skills.py'], sudo: true },
  'live-check': { files: ['morkahja-live-check.py'], sudo: false },
}

/** The shell command for the server. `files` is `[{name, source}]`. */
export function remoteCommand(files, { sudo, args = [], passwordStdin = false }) {
  for (const text of [...files.map(file => file.name), ...args]) {
    if (!/^[A-Za-z0-9_.-]+$/.test(text)) throw new Error('UNSAFE_ARGUMENT')
  }
  const python = ['python3 -I "$d/' + files[0].name + '"', ...args].join(' ')
  return [
    'set -eu', 'd=$(mktemp -d)',
    `trap 'rm -rf -- "$d"' EXIT`, "trap 'exit 1' HUP INT TERM",
    ...files.map(({ name, source }) => `printf %s ${Buffer.from(source).toString('base64')} | base64 -d > "$d/${name}"`),
    (sudo ? passwordStdin ? "sudo -S -p '' " : 'sudo ' : '') + python,
  ].join('; ')
}

export function setupSshArgs(config, command, terminal) {
  return ['-F', '/dev/null', terminal ? '-t' : '-T',
    '-o', 'StrictHostKeyChecking=yes', '-o', 'UserKnownHostsFile=' + sshKnownHostsPath(),
    '-o', 'GlobalKnownHostsFile=/dev/null', '-o', 'UpdateHostKeys=no',
    '-o', 'IdentitiesOnly=yes', '-o', 'PreferredAuthentications=publickey',
    '-o', 'ForwardAgent=no', '-o', 'ForwardX11=no', '-o', 'ConnectTimeout=10',
    '-p', String(config.sshPort), '-i', config.sshIdentityFile, '-l', config.sshUser,
    config.host, command]
}

/** The administrator login, with the same file, key and host checks as the app. */
export async function administratorLogin(env = process.env) {
  const path = env.BABUNI_MORKAHJA_MODERATION_CONFIG ||
    join(env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'babuni-admin', 'morkahja-moderation.json')
  let host
  try { host = JSON.parse(await readFile(path, 'utf8')).host } catch { return { ok: false, code: 'REMOTE_CONFIG_UNAVAILABLE' } }
  return readMorkahjaModerationConfig({ projectId: 'morkahja', kind: 'postgres-ssh-moderation', target: host },
    { ...env, BABUNI_MORKAHJA_REMOTE_MODERATION: 'enabled' })
}

async function main(argv) {
  const [name, ...flags] = argv
  const task = Object.hasOwn(TASKS, name ?? '') ? TASKS[name] : null
  if (!task || flags.some(flag => !['--print', '--password-stdin'].includes(flag))) {
    console.error('Usage: node scripts/server-setup.mjs <' + Object.keys(TASKS).join('|') + '> [--print] [--password-stdin]')
    return 2
  }
  const login = await administratorLogin()
  if (!login.ok) {
    console.error('The private server configuration cannot be used (' + login.code + '). See config/morkahja-moderation.example.json.')
    return 1
  }
  const args = []
  if (task.deployLogin) {
    const deploy = await readWebsiteDeployConfig()
    if (!deploy.ok) {
      console.error('The private website deployment settings cannot be used (' + deploy.code + '). See config/website-deploy.example.json.')
      return 1
    }
    args.push('--install', deploy.config.sshUser)
  }
  const passwordStdin = task.sudo && flags.includes('--password-stdin')
  const files = await Promise.all(task.files.map(async file =>
    ({ name: file, source: await readFile(new URL(file, import.meta.url)) })))
  const ssh = setupSshArgs(login.config, remoteCommand(files, { sudo: task.sudo, args, passwordStdin }), task.sudo && !passwordStdin)
  if (flags.includes('--print')) {
    console.log(['ssh', ...ssh].map(part => /^[\w./:=@-]+$/.test(part) ? part : "'" + part.replaceAll("'", `'\\''`) + "'").join(' '))
    return 0
  }
  return await new Promise(resolve => {
    const child = spawn('ssh', ssh, { shell: false, stdio: 'inherit', env: childEnvironment() })
    child.on('error', () => { console.error('SSH could not be started.'); resolve(1) })
    child.on('close', code => resolve(code ?? 1))
  })
}

if (process.argv[1] === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2))
