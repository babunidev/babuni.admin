import { readdir, stat, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

// Decides whether the desktop app must rebuild `dist/` before it opens: after
// a `git pull` or an edit, the newest source file is newer than the last build.

const INPUTS = ['src', 'public', 'index.html', 'vite.config.ts', 'package-lock.json',
  'tsconfig.json', 'tsconfig.app.json']
export const STAMP = '.babuni-desktop-build'

async function newest(path) {
  const info = await stat(path).catch(() => null)
  if (!info) return 0
  if (!info.isDirectory()) return info.mtimeMs
  let latest = info.mtimeMs
  for (const entry of await readdir(path)) latest = Math.max(latest, await newest(join(path, entry)))
  return latest
}

export async function sourceVersion(root) {
  let latest = 0
  for (const input of INPUTS) latest = Math.max(latest, await newest(join(root, input)))
  return Math.floor(latest)
}

/** True when `dist/` is missing, was built by something else, or is older than the sources. */
export async function needsBuild(root) {
  const recorded = await readFile(join(root, 'dist', STAMP), 'utf8').catch(() => '')
  const index = await stat(join(root, 'dist', 'index.html')).catch(() => null)
  return !index || recorded.trim() !== String(await sourceVersion(root))
}

export async function recordBuild(root, version) {
  await writeFile(join(root, 'dist', STAMP), String(version) + '\n')
}
