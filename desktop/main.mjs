import { app, BrowserWindow, Menu, dialog, shell, session } from 'electron'
import { spawn } from 'node:child_process'
import { request } from 'node:http'
import { accessSync, constants, createWriteStream, mkdirSync, statSync, renameSync } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { launcherEnv, serviceEnv } from '../scripts/devEnv.mjs'
import { createUiGateway } from '../local-service/uiGateway.mjs'
import { attachSessionHeader } from './sessionHeader.mjs'
import { needsBuild, recordBuild, sourceVersion } from './buildCheck.mjs'

// Babuni Admin as its own desktop window. It starts the same local service as
// `npm run dev`, serves the built UI on loopback through `uiGateway.mjs`, and
// shows it in an Electron window instead of a browser tab. Fixed ports differ
// from `npm run dev` (5180/5191), so both can run at the same time.

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..')
const UI_PORT = Number(process.env.BABUNI_APP_UI_PORT || '5280')
const SERVICE_PORT = Number(process.env.BABUNI_APP_SERVICE_PORT || '5291')
const ICON = join(ROOT, 'desktop', 'icon.png')
const STATE_DIR = join(process.env.XDG_STATE_HOME || join(homedir(), '.local', 'state'), 'babuni-admin')
const BACKGROUND = '#0b0d10'

app.setName('Babuni Admin')
if (process.platform === 'linux') app.setDesktopName('babuni-admin.desktop')

let log = process.stdout
let service = null
let gateway = null
let mainWindow // undefined until the main window first opens, then null once closed
let quitting = false

function openLog() {
  mkdirSync(STATE_DIR, {recursive: true, mode: 0o700})
  const file = join(STATE_DIR, 'desktop.log')
  try { if (statSync(file).size > 2_000_000) renameSync(file, file + '.1') } catch { /* no log yet */ }
  log = createWriteStream(file, {flags: 'a', mode: 0o600})
  log.write(`\n--- ${new Date().toISOString()} Babuni Admin starting\n`)
}

/** The system Node that `npm run dev` uses too: the service hands its own
 * `process.execPath` to child scripts, so it must be a real Node, not Electron. */
function findNode() {
  const dirs = [...(process.env.PATH || '').split(':'), '/usr/local/bin', '/usr/bin']
  for (const dir of dirs.filter(Boolean)) {
    try { accessSync(join(dir, 'node'), constants.X_OK); return join(dir, 'node') } catch { /* next */ }
  }
  throw new Error('Node.js was not found. Install it (sudo dnf install nodejs) and start Babuni Admin again.')
}

function runNode(args, env = process.env) {
  return spawn(findNode(), args, {cwd: ROOT, env, stdio: ['ignore', 'pipe', 'pipe']})
}

function splash(text) {
  const win = new BrowserWindow({width: 420, height: 160, frame: false, resizable: false,
    backgroundColor: BACKGROUND, icon: ICON, show: true, webPreferences: {sandbox: true}})
  const html = `<body style="margin:0;height:100vh;display:grid;place-items:center;background:${BACKGROUND};` +
    `color:#d9c58f;font:15px system-ui,sans-serif">${text}</body>`
  win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html))
  return win
}

async function buildIfNeeded() {
  if (!await needsBuild(ROOT)) return
  const version = await sourceVersion(ROOT)
  const win = splash('Updating Babuni Admin…')
  try {
    await new Promise((resolve, reject) => {
      const child = runNode([join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'build'])
      child.stdout.pipe(log, {end: false})
      child.stderr.pipe(log, {end: false})
      child.on('error', reject)
      child.on('exit', code => code === 0 ? resolve() : reject(new Error('The UI build failed (exit ' + code + ').')))
    })
    await recordBuild(ROOT, version)
  } finally { win.destroy() }
}

function serviceHealthy(token) {
  return new Promise(resolve => {
    const req = request({host: '127.0.0.1', port: SERVICE_PORT, path: '/health', method: 'GET', timeout: 1000,
      headers: {host: '127.0.0.1:' + SERVICE_PORT, 'x-babuni-service-key': token, 'x-babuni-local': '1'}},
    res => { res.resume(); resolve(res.statusCode === 200) })
    req.on('error', () => resolve(false))
    req.on('timeout', () => { req.destroy(); resolve(false) })
    req.end()
  })
}

async function startService(env) {
  if (quitting) throw new Error('Quitting')
  service = runNode(['--experimental-strip-types', join(ROOT, 'local-service', 'server.mjs')], serviceEnv(env))
  service.stdout.pipe(log, {end: false})
  service.stderr.pipe(log, {end: false})
  let exited = null
  service.on('exit', code => {
    exited = code ?? 1
    if (quitting) return
    dialog.showErrorBox('Babuni Admin', 'The local service stopped unexpectedly (exit ' + exited + ').\n' +
      'Details are in ' + join(STATE_DIR, 'desktop.log'))
    app.quit()
  })
  for (let i = 0; i < 60; i++) {
    if (exited !== null) throw new Error('The local service did not start (exit ' + exited + ').')
    if (await serviceHealthy(env.BABUNI_LOCAL_SERVICE_TOKEN)) return
    await new Promise(r => setTimeout(r, 250))
  }
  throw new Error('The local service did not answer on port ' + SERVICE_PORT + '.')
}

function startGateway(env) {
  gateway = createUiGateway({distDir: join(ROOT, 'dist'), uiPort: UI_PORT, servicePort: SERVICE_PORT,
    serviceToken: env.BABUNI_LOCAL_SERVICE_TOKEN, sessionToken: env.BABUNI_UI_SESSION_TOKEN})
  return new Promise((resolve, reject) => {
    gateway.once('error', reject)
    gateway.listen(UI_PORT, '127.0.0.1', resolve)
  })
}

function setMenu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label: 'File', submenu: [{role: 'quit'}]},
    {role: 'editMenu'},
    {label: 'View', submenu: [{role: 'reload'}, {role: 'forceReload'}, {role: 'toggleDevTools'},
      {type: 'separator'}, {role: 'resetZoom'}, {role: 'zoomIn'}, {role: 'zoomOut'},
      {type: 'separator'}, {role: 'togglefullscreen'}]},
  ]))
}

function openWindow() {
  const origin = 'http://127.0.0.1:' + UI_PORT
  mainWindow = new BrowserWindow({width: 1440, height: 920, minWidth: 900, minHeight: 600,
    title: 'Babuni Admin', icon: ICON, backgroundColor: BACKGROUND, autoHideMenuBar: true, show: false,
    webPreferences: {contextIsolation: true, sandbox: true, nodeIntegration: false, spellcheck: false}})
  mainWindow.once('ready-to-show', () => { mainWindow.maximize(); mainWindow.show() })
  mainWindow.on('closed', () => { mainWindow = null })
  const external = url => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(origin + '/')) shell.openExternal(url)
  }
  // Links to GitHub or the website open in the normal browser; the app window
  // itself only ever shows the local UI.
  mainWindow.webContents.setWindowOpenHandler(({url}) => { external(url); return {action: 'deny'} })
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (url === origin || url.startsWith(origin + '/')) return
    event.preventDefault()
    external(url)
  })
  mainWindow.loadURL(origin + '/')
}

function stopAll() {
  quitting = true
  gateway?.close()
  if (service && service.exitCode === null) service.kill('SIGTERM')
}

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })
  app.on('before-quit', stopAll)
  // The start-up splash closing must not end the app; only the main window does.
  app.on('window-all-closed', () => { if (mainWindow !== undefined) app.quit() })
  process.on('exit', () => { if (service && service.exitCode === null) service.kill('SIGTERM') })
  app.whenReady().then(async () => {
    openLog()
    setMenu()
    // The UI needs no camera, microphone, notifications or similar.
    session.defaultSession.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
    const env = launcherEnv(process.env, SERVICE_PORT, UI_PORT)
    await buildIfNeeded()
    await startService(env)
    await startGateway(env)
    attachSessionHeader(session.defaultSession.webRequest, {origin: 'http://127.0.0.1:' + UI_PORT,
      token: env.BABUNI_UI_SESSION_TOKEN, isOwnWindow: id => Boolean(mainWindow) && id === mainWindow.webContents.id})
    openWindow()
  }).catch(error => {
    log.write('Start failed: ' + (error?.stack || error) + '\n')
    dialog.showErrorBox('Babuni Admin could not start', String(error?.message || error) +
      '\n\nDetails are in ' + join(STATE_DIR, 'desktop.log'))
    stopAll()
    app.quit()
  })
}
