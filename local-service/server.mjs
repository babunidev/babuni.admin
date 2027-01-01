import { createServer } from 'node:http'
import { timingSafeEqual } from 'node:crypto'
import { readJsonBody as body } from './readJsonBody.mjs'
import { inspectContent } from './inspectContent.mjs'
import { probeProfile, inspectionState } from './connectionHealth.mjs'
import { probeBabuniDevConnection, checkBabuniDevAdministrator } from './babuniDevConnections.mjs'
import { listDocuments as listPortfolioDocuments, runPublish as runPortfolioDocument } from './portfolioDocuments.mjs'
import {
  listSources as listPortfolioSources, checkoutState as portfolioCheckoutState, runPull as runPortfolioPull,
  commitAndPushSnapshot, runSitePublish, siteStatus, repositoryChanges, publishAll,
} from './portfolioSite.mjs'
import { publishLockHolder } from './publishLock.mjs'
import { planReleaseCleanup, applyReleaseCleanup } from './portfolioReleases.mjs'
import { portfolioStatistics, isStatisticsActive } from './portfolioStatistics.mjs'
import { loadDeployKey } from './deployKeyAgent.mjs'
import { readBuildSettings, writeBuildSettings } from './portfolioBuildSettings.mjs'
import { listSessions, readGroups, writeGroups, openSessions, tools as sessionTools } from './claudeSessions.mjs'
import { documentDiff } from './portfolioDiff.mjs'
import { projectOverview, projectDocuments, projectDocument } from './projectOverview.mjs'
import { connectLocal, disconnectLocal } from './connectionLifecycle.mjs'
import { preflightSshHost } from './sshHostPreflight.mjs'
import { probeMorkahjaPostgres, isSshProbeActive, fetchMorkahjaReadOnly } from './sshPostgresProbe.mjs'
import { stopAllSshTunnels } from './sshTunnel.mjs'
import { parsePlayerPage } from './morkahjaReadOnly.mjs'
import { performMorkahjaModeration, isModerationActive } from './morkahjaModerationRunner.mjs'
import { performMorkahjaContent, isContentActive, stopAllContentSsh } from './morkahjaContentRunner.mjs'
import { commitMorkahjaContent, commitMorkahjaImage } from './morkahjaContentGit.mjs'
import { writeMorkahjaImage } from './morkahjaImageWrite.mjs'
import { backupMorkahjaDatabase, readBackupStatus } from './morkahjaDbBackup.mjs'
import { recordAction } from './actionLog.mjs'
import { restoreSkillCharges } from './morkahjaSkillRestore.mjs'
import { morkahjaImageCache } from './morkahjaImageCache.mjs'
import { devStackStatus, restartDevStack } from './morkahjaDevStack.mjs'
import { credentialStatus, keyringHealth, clearCredential, requiresCredential } from './keyring.mjs'
import { hasCapability, specForProfile } from '../vite/connectionAdapters.ts'
import { LocalConnectionRegistry } from '../vite/localConnectionRegistry.ts'

const PORT = Number(process.env.BABUNI_LOCAL_SERVICE_PORT || '5191')
const TOKEN = process.env.BABUNI_LOCAL_SERVICE_TOKEN
// Kept here only: no program this service starts needs either token.
delete process.env.BABUNI_LOCAL_SERVICE_TOKEN
delete process.env.BABUNI_UI_SESSION_TOKEN
const UI_PORT = Number(process.env.BABUNI_UI_PORT || '5180')
if (!TOKEN || TOKEN.length < 32 || !Number.isInteger(PORT) || PORT < 1024 || PORT > 65535 ||
  !Number.isInteger(UI_PORT) || UI_PORT < 1024 || UI_PORT > 65535) {
  throw new Error('Local service requires a strong ephemeral token and valid ports')
}
const registry = new LocalConnectionRegistry(process.env.BABUNI_TEST_PROFILE_FILE)
const states = new Map()
let portfolioReport = null
let portfolioCheckActive = false
function send(res, code, data) {
  res.writeHead(code, {'Content-Type':'application/json; charset=utf-8',
    'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'})
  res.end(JSON.stringify(withActionLog(res,data)))
}
/** An answer whose action could not be written to the action log says so, next
 * to the action's own unchanged result. */
const withActionLog = (res,data) => res.actionLogFailed ? {...data,actionLog:'failed'} : data
/** Logs one finished action; a failure is marked on the answer, never thrown. */
async function record(res,action,target,result,extra) {
  if (!await recordAction(action,target,result,extra)) res.actionLogFailed = true
}
/**
 * A save that reports its steps as they finish, when the UI asks for
 * `application/x-ndjson`: one `{event:'step'}` line per finished step, then
 * one `{event:'done',status,body}` line. Errors before the first step still
 * answer as plain JSON, so both kinds of client read every outcome.
 */
function progressReply(req, res) {
  const streaming = /application\/x-ndjson/.test(String(req.headers.accept || ''))
  const start = () => {
    if (res.headersSent) return
    res.writeHead(200, {'Content-Type':'application/x-ndjson; charset=utf-8',
      'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff'})
  }
  return {
    step(event) {
      if (!streaming) return
      start()
      res.write(JSON.stringify({...event, event:'step'}) + '\n')
    },
    send(code, data) {
      if (!res.headersSent) return send(res, code, data)
      res.end(JSON.stringify({event:'done', status:code, body:withActionLog(res,data)}) + '\n')
    },
  }
}
/** The GitHub half of a content save, as log facts. */
const gitFacts = git => ({git:git?.ok===true,pushed:git?.pushed===true,commit:git?.commit,gitCode:git?.code})
function validKey(supplied) {
  if (typeof supplied !== 'string') return false
  const a = Buffer.from(supplied)
  const b = Buffer.from(TOKEN)
  return a.length === b.length && timingSafeEqual(a,b)
}
async function listedProfile(profile) {
  const last=states.get(profile.id) || {
    state:'not-configured',code:'NOT_CHECKED',detail:'No connection test performed.',
  }
  const credential=requiresCredential(profile) ? await credentialStatus(profile) : 'not-required'
  const adapter=specForProfile(profile)
  return {...profile,...last,credential,capabilities:adapter?.capabilities || []}
}
const server=createServer(async(req,res)=>{
  const peer=req.socket.remoteAddress
  if (!['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer)) return send(res,403,{error:'LOCAL_ONLY'})
  if (!['127.0.0.1:'+PORT,'localhost:'+PORT].includes(req.headers.host)) {
    return send(res,403,{error:'HOST_DENIED'})
  }
  if (!validKey(req.headers['x-babuni-service-key']) || req.headers['x-babuni-local']!=='1') {
    return send(res,403,{error:'ACCESS_DENIED'})
  }
  if (req.headers['sec-fetch-site'] && !['same-origin','none'].includes(req.headers['sec-fetch-site'])) {
    return send(res,403,{error:'CROSS_SITE_DENIED'})
  }
  const origin=req.headers.origin
  if (origin) {
    try {
      const parsed=new URL(origin)
      const allowed=parsed.protocol==='http:' && ['127.0.0.1','localhost'].includes(parsed.hostname) &&
        parsed.port===String(UI_PORT) && parsed.pathname==='/' && !parsed.username && !parsed.password
      if (!allowed) return send(res,403,{error:'ORIGIN_DENIED'})
    } catch { return send(res,403,{error:'ORIGIN_DENIED'}) }
  }
  if (!['GET','HEAD'].includes(req.method) && !origin) return send(res,403,{error:'ORIGIN_REQUIRED'})
  try {
    const path=new URL(req.url || '/', 'http://127.0.0.1').pathname.replace(/^\/local-connections-api/,'') || '/'
    if (req.method==='GET' && path==='/health') return send(res,200,{
      ok:true,service:'available',mode:'local-only',
      keyring:await keyringHealth(),checkedAt:new Date().toISOString(),
    })
    // One fixed Babuni Dev administrator derives its host from the approved
    // Morkahja operator profile; no separate website or GitHub profile to create.
    if (req.method==='GET' && path==='/portfolio/status') {
      const admins=registry.list().filter(p=>
        p.projectId==='morkahja' && p.kind==='postgres-ssh-moderation')
      return send(res,200,{
        configured:admins.length===1,
        host:admins.length===1 ? admins[0].target : null,
        repository:'babunidev/babuni.dev',website:'www.babuni.dev',
        report:portfolioReport,
        legacyProfileCount:registry.list().filter(p=>
          p.projectId==='morkahja' && p.kind==='postgres-ssh').length,
      })
    }
    if (req.method==='POST' && path==='/portfolio/check') {
      if(portfolioCheckActive)return send(res,409,{error:'PORTFOLIO_CHECK_BUSY'})
      const admins=registry.list().filter(p=>
        p.projectId==='morkahja' && p.kind==='postgres-ssh-moderation')
      if(admins.length!==1)return send(res,409,{error:'ADMIN_CONNECTION_MISSING'})
      portfolioCheckActive=true
      try {
        const report=await checkBabuniDevAdministrator(admins[0])
        portfolioReport=report
        return send(res,200,report)
      } finally {portfolioCheckActive=false}
    }
    // Explicit retirement of the superseded Overview-only profile. No other
    // workspace accounts, moderation profiles or SSH configurations are touched.
    // Babuni Dev documents: fixed allowlist, fixed script, one run at a time.
    if (req.method==='GET' && path==='/portfolio/documents') {
      try { return send(res,200,{documents:await listPortfolioDocuments()}) }
      catch(error) { return send(res,409,{error:error.message==='CHECKOUT_UNAVAILABLE'?'CHECKOUT_UNAVAILABLE':'DOCUMENT_LIST_FAILED'}) }
    }
    if (req.method==='POST' && (path==='/portfolio/document-check' || path==='/portfolio/document-publish')) {
      const input=await body(req)
      const publishing=path==='/portfolio/document-publish'
      try {
        const result=await runPortfolioDocument(input?.path,publishing)
        if(publishing)await record(res,'website-publish-document',input?.path,result,
          {published:result.published,release:result.newRelease})
        return send(res,result.ok?200:502,result)
      } catch(error) {
        const known=['DOCUMENT_PATH_DENIED','PUBLISH_BUSY','CHECKOUT_UNAVAILABLE']
        const code=known.includes(error.message)?error.message:'PUBLISH_FAILED'
        if(publishing)await record(res,'website-publish-document',input?.path,{ok:false,code})
        return send(res,code==='DOCUMENT_PATH_DENIED'?400:409,{error:code})
      }
    }
    // Documents from the other connected repositories: pull into the snapshot,
    // commit and push only that file, then build and publish origin/main.
    // Fixed scripts, one lock shared with document publishing.
    if (req.method==='GET' && path==='/portfolio/sources') {
      try {
        const [sources,state]=await Promise.all([listPortfolioSources(),portfolioCheckoutState()])
        return send(res,200,{sources,state,busy:publishLockHolder()})
      } catch { return send(res,409,{error:'CHECKOUT_UNAVAILABLE'}) }
    }
    if (req.method==='GET' && path==='/portfolio/site-status') {
      try { return send(res,200,{...await siteStatus(),busy:publishLockHolder()}) }
      catch { return send(res,409,{error:'CHECKOUT_UNAVAILABLE'}) }
    }
    // What changed inside one document the last all-repository check listed. Read-only.
    if (req.method==='POST' && path==='/portfolio/document-diff') {
      const input=await body(req)
      try {
        return send(res,200,await documentDiff(String(input?.repository ?? ''),String(input?.path ?? '')))
      } catch(error) {
        const code=['CHANGE_NOT_LISTED','CHECKOUT_UNAVAILABLE','GITHUB_READ_FAILED','DOCUMENT_TOO_LARGE'].includes(error.message)
          ?error.message:'PORTFOLIO_OPERATION_FAILED'
        return send(res,code==='CHANGE_NOT_LISTED'?400:409,{error:code})
      }
    }
    // Old website releases on the VPS: a read-only check, then removal of exactly
    // the checked releases. Live, rollback and newest releases are never removed.
    if (req.method==='POST' && (path==='/portfolio/releases-check' || path==='/portfolio/releases-cleanup')) {
      await body(req)
      const removing=path==='/portfolio/releases-cleanup'
      const admins=registry.list().filter(p=>p.projectId==='morkahja' && p.kind==='postgres-ssh-moderation')
      if(admins.length!==1)return send(res,409,{error:'ADMIN_CONNECTION_MISSING'})
      try {
        const result=removing ? await applyReleaseCleanup(admins[0]) : await planReleaseCleanup(admins[0])
        if(removing)await record(res,'website-releases-cleanup','babuni.dev',result,{removed:result.removed?.length})
        return send(res,result.ok?200:502,result)
      } catch(error) {
        const code=['PUBLISH_BUSY','CHECK_REQUIRED','NOTHING_TO_REMOVE'].includes(error.message)?error.message:'PORTFOLIO_OPERATION_FAILED'
        if(removing)await record(res,'website-releases-cleanup','babuni.dev',{ok:false,code})
        return send(res,409,{error:code})
      }
    }
    // babuni.dev visitor statistics: one fixed read-only report command on the
    // server, aggregate counts only. The browser picks one of the fixed ranges.
    if (req.method==='POST' && path==='/portfolio/statistics') {
      const input=await body(req)
      const admins=registry.list().filter(p=>p.projectId==='morkahja' && p.kind==='postgres-ssh-moderation')
      if(admins.length!==1)return send(res,200,{ok:false,error:'ADMIN_CONNECTION_MISSING',build:await readBuildSettings()})
      const range=typeof input?.range==='string'?input.range:'30d'
      const result=await portfolioStatistics(admins[0],{range,refresh:input?.refresh===true})
      // A server-side failure is an answer, not a local service fault: 200 with ok:false.
      return send(res,result.error==='RANGE_INVALID'?400:200,result)
    }
    // Load the fixed website deployment key into the desktop's SSH agent. The
    // passphrase goes from KDE's password window straight to ssh-add.
    if (req.method==='POST' && path==='/portfolio/deploy-key-load') {
      await body(req)
      return send(res,200,await loadDeployKey())
    }
    // The saved website build choice (statistics on or off for every check and publish).
    if (req.method==='POST' && path==='/portfolio/build-settings') {
      const input=await body(req)
      if(typeof input?.visitorStatistics!=='boolean')return send(res,400,{error:'SETTING_INVALID'})
      if(publishLockHolder())return send(res,409,{error:'PUBLISH_BUSY'})
      return send(res,200,await writeBuildSettings({visitorStatistics:input.visitorStatistics}))
    }
    // Claude Code session groups (local PC only): list saved sessions, keep
    // named groups, open a group as Konsole tabs with fixed commands.
    if (req.method==='GET' && path==='/claude-sessions') {
      const list=await listSessions()
      // A damaged groups file is reported, not overwritten or answered as 5xx.
      const groups=await readGroups().then(g=>({groups:g}),e=>({groups:[],groupsError:e.message}))
      const found=sessionTools()
      return send(res,200,{...list,...groups,konsole:Boolean(found.konsole),claude:Boolean(found.claude)})
    }
    if (req.method==='POST' && path==='/claude-sessions/groups') {
      const input=await body(req,64*1024)
      try { return send(res,200,{groups:await writeGroups(input?.groups)}) }
      catch(error) { if(/^GROUP/.test(error.message))return send(res,400,{error:error.message}); throw error }
    }
    if (req.method==='POST' && path==='/claude-sessions/open') {
      const input=await body(req)
      try { return send(res,200,await openSessions(input?.sessions)) }
      catch(error) {
        if(['SESSIONS_INVALID','KONSOLE_MISSING','CLAUDE_MISSING'].includes(error.message))return send(res,400,{error:error.message})
        throw error
      }
    }
    // Projects overview above the workspaces: website project list from the
    // babuni.dev checkout, commits and Markdown read live from GitHub. Read-only.
    const projectRoutes={
      '/projects/list':input=>projectOverview(input?.refresh===true),
      '/projects/documents':input=>projectDocuments(input?.id),
      '/projects/document':input=>projectDocument(input?.id,String(input?.path ?? '')),
    }
    if (req.method==='POST' && Object.hasOwn(projectRoutes,path)) {
      const input=await body(req)
      try { return send(res,200,await projectRoutes[path](input)) }
      catch(error) {
        const known=['CHECKOUT_UNAVAILABLE','GITHUB_READ_FAILED','PROJECT_UNKNOWN','PROJECT_NOT_CONNECTED',
          'DOCUMENT_NOT_LISTED','DOCUMENT_TOO_LARGE']
        const code=known.includes(error.message)?error.message:'PROJECTS_OPERATION_FAILED'
        return send(res,['PROJECT_UNKNOWN','DOCUMENT_NOT_LISTED'].includes(code)?400:409,{error:code})
      }
    }
    const siteRoutes={
      '/portfolio/changes':input=>repositoryChanges(input?.refresh===true),
      '/portfolio/publish-all':input=>publishAll(input?.acceptRemovals===true),
      '/portfolio/pull-check':input=>runPortfolioPull(input?.target,false),
      '/portfolio/pull-write':input=>runPortfolioPull(input?.target,true,input?.acceptRemovals===true),
      '/portfolio/snapshot-push':()=>commitAndPushSnapshot(),
      '/portfolio/site-check':()=>runSitePublish(false),
      '/portfolio/site-publish':()=>runSitePublish(true),
    }
    // Of these, the ones that write, push or publish are recorded.
    const siteActions={
      '/portfolio/publish-all':'website-publish-all','/portfolio/pull-write':'website-pull-documents',
      '/portfolio/snapshot-push':'website-push-documents','/portfolio/site-publish':'website-publish',
    }
    if (req.method==='POST' && Object.hasOwn(siteRoutes,path)) {
      const input=await body(req)
      const action=siteActions[path]
      const target=path==='/portfolio/pull-write'?input?.target:'babuni.dev'
      try {
        const result=await siteRoutes[path](input)
        const site=result.steps?.site ?? result
        if(action)await record(res,action,target,result,{published:site.published,release:site.newRelease,
          commit:site.commit,step:result.ok?undefined:result.step})
        return send(res,result.ok?200:502,result)
      } catch(error) {
        const known=['SOURCE_DENIED','PUBLISH_BUSY','CHECKOUT_UNAVAILABLE','CHECK_REQUIRED','REMOVALS_NOT_ACCEPTED',
          'FETCH_FAILED','SNAPSHOT_DIRTY','NOT_ON_MAIN','BEHIND_ORIGIN','UNPUSHED_OTHER_COMMITS','NOTHING_TO_COMMIT','COMMIT_FAILED','ORIGIN_MOVED']
        const code=known.includes(error.message)?error.message:'PORTFOLIO_OPERATION_FAILED'
        if(action)await record(res,action,target,{ok:false,code})
        return send(res,code==='SOURCE_DENIED'?400:409,{error:code})
      }
    }
    // Morkahja local development stack (game server + client) on this PC.
    if (req.method==='GET' && path==='/morkahja/dev-stack') {
      try { return send(res,200,await devStackStatus()) }
      catch { return send(res,503,{error:'DEV_STACK_STATUS_FAILED'}) }
    }
    if (req.method==='POST' && path==='/morkahja/dev-stack/restart') {
      try {
        // 200 either way: a slow game start is not a local-service failure.
        return send(res,200,await restartDevStack())
      } catch(error) {
        const known=['DEV_STACK_BUSY','GAME_CHECKOUT_UNAVAILABLE','PORT_HELD_BY_OTHER_PROGRAM']
        return send(res,409,{error:known.includes(error.message)?error.message:'DEV_STACK_START_FAILED'})
      }
    }
    // When the last database backup was downloaded, for the weekly reminder.
    if (req.method==='GET' && path==='/morkahja/database-backup-status') {
      return send(res,200,await readBackupStatus())
    }
    if (req.method==='POST' && path==='/maintenance/retire-legacy') {
      const all=registry.list()
      if(all.filter(p=>p.projectId==='morkahja' && p.kind==='postgres-ssh-moderation').length!==1) {
        return send(res,409,{error:'ADMIN_CONNECTION_MISSING'})
      }
      if(isSshProbeActive() || isModerationActive() || isContentActive() || portfolioCheckActive || isStatisticsActive())
        return send(res,409,{error:'REMOTE_PROBE_BUSY'})
      const legacy=all.filter(p=>p.projectId==='morkahja' && p.kind==='postgres-ssh')
      for(const profile of legacy) {
        try {await clearCredential(profile)}
        catch{return send(res,503,{error:'KEYRING_UNAVAILABLE'})}
        registry.remove(profile.id)
        states.delete(profile.id)
      }
      return send(res,200,{ok:true,removed:legacy.length})
    }
    if (req.method==='GET' && path==='/') return send(res,200,{
      profiles:await Promise.all(registry.list().map(listedProfile)),
    })
    if (req.method==='POST' && path==='/') {
      const profile=registry.add(await body(req))
      return send(res,201,{profile})
    }
    const match=/^\/([0-9a-f-]{36})(?:\/(test|inspect|connect|disconnect|reconnect|probe|read-overview|read-players|read-dashboard|moderation-players|moderation-detail|moderation-timeout|moderation-ban|moderation-unban|content-read|content-write|content-image-upload|content-image|content-image-sync|content-image-status|database-backup|skill-restore))?$/i.exec(path)
    if (!match) return send(res,404,{error:'NOT_FOUND'})
    const id=match[1]
    const action=match[2]
    const profile=registry.list().find(p=>p.id===id)
    if (!profile) return send(res,404,{error:'NOT_FOUND'})

    if (['PUT','DELETE'].includes(req.method) && !action &&
        ((profile.kind==='postgres-ssh' && isSshProbeActive()) ||
        (profile.kind==='postgres-ssh-moderation' && (isModerationActive() || isContentActive())) ||
        (profile.kind==='ssh-content' && isContentActive()))) return send(res,409,{error:'REMOTE_PROBE_BUSY'})
    if (req.method==='PUT' && !action) {
      const previous=profile.target
      const updated=registry.update(id,await body(req))
      if (previous!==updated.target) states.delete(id)
      return send(res,200,{profile:await listedProfile(updated)})
    }
    if (req.method==='DELETE' && !action) {
      if (requiresCredential(profile)) {
        try { await clearCredential(profile) }
        catch { return send(res,503,{error:'KEYRING_UNAVAILABLE'}) }
      }
      const ok=registry.remove(id)
      if (ok) states.delete(id)
      return send(res,ok?200:404,{ok})
    }
    if (req.method==='POST' && action==='test') {
      const previous=states.get(id) || {}
      const result=hasCapability(profile,'ssh:preflight')
        ? await preflightSshHost(profile)
        : hasCapability(profile,'github:probe') || hasCapability(profile,'website:probe')
          ? {...await probeBabuniDevConnection(profile,previous), credential:await credentialStatus(profile)}
          : await probeProfile(profile,previous)
      const status=previous.state==='connected' && result.state==='available'
        ? {...result,state:'connected',code:'LOCAL_READ_ONLY_CONNECTED'} : result
      states.set(id,status)
      return send(res,200,{status})
    }
    if (req.method==='POST' && action==='probe') {
      if (!hasCapability(profile,'ssh:probe')) return send(res,403,{error:'CAPABILITY_DENIED'})
      const status=await probeMorkahjaPostgres(profile)
      states.set(id,status)
      return send(res,200,{status})
    }
    if (req.method==='POST' && ['read-overview','read-players','read-dashboard'].includes(action)) {
      if (!hasCapability(profile,'ssh:read')) return send(res,403,{error:'CAPABILITY_DENIED'})
      let page=1
      if(action==='read-players' || action==='read-dashboard') {
        try {page=parsePlayerPage(await body(req))}
        catch {return send(res,400,{error:'INVALID_PAGE'})}
      }
      const kind=action==='read-overview'?'overview':action==='read-dashboard'?'dashboard':'players'
      const report=await fetchMorkahjaReadOnly(profile,kind,page)
      if(!report.ok) {
        const code=report.code==='REMOTE_PROBE_BUSY'?409:
          ['REMOTE_PROBE_DISABLED','REMOTE_READ_DISABLED','REMOTE_SCOPE_DENIED'].includes(report.code)?403:422
        return send(res,code,{error:report.code})
      }
      states.set(id,{
        state:'disconnected',code:'REMOTE_READ_COMPLETED',
        detail:'Approved read-only snapshot retrieved; SSH tunnel closed.',
        checkedAt:report.checkedAt,lastSuccessAt:report.checkedAt,
      })
      return send(res,200,report)
    }
    if (req.method==='POST' && action?.startsWith('moderation-')) {
      if(!hasCapability(profile,'ssh:moderation')) return send(res,403,{error:'CAPABILITY_DENIED'})
      let payload
      try {payload=await body(req)}
      catch {return send(res,400,{error:'INVALID_MODERATION_BODY'})}
      const op=action.slice('moderation-'.length)
      const result=await performMorkahjaModeration(profile,op,payload)
      if(['timeout','ban','unban'].includes(op))await record(res,'moderation-'+op,payload?.playerId,result,
        op==='timeout'?{durationMinutes:payload?.durationMinutes}:{})
      if(!result.ok) {
        const status=['REMOTE_MODERATION_BUSY','PLAYER_PERMANENTLY_BANNED'].includes(result.code)?409:
          result.code==='INVALID_MODERATION_BODY'?400:
          ['REMOTE_MODERATION_DISABLED','REMOTE_MODERATION_WRITE_DISABLED','REMOTE_SCOPE_DENIED'].includes(result.code)?403:422
        return send(res,status,{error:result.code})
      }
      states.set(id,{
        state:'disconnected',code:'REMOTE_MODERATION_COMPLETED',
        detail:'Authorized scoped moderation operation completed; SSH tunnel closed.',
        checkedAt:result.checkedAt,lastSuccessAt:result.checkedAt,
      })
      return send(res,200,result)
    }
    if (req.method==='POST' && ['content-read','content-write'].includes(action)) {
      if(!hasCapability(profile,'ssh:content'))return send(res,403,{error:'CAPABILITY_DENIED'})
      let payload
      try {payload=await body(req,128*1024)}
      catch {return send(res,400,{error:'CONTENT_INVALID_REQUEST'})}
      const request={...payload,action:action==='content-read'?'read':'write'}
      const reply=progressReply(req,res)
      const report=await performMorkahjaContent(profile,request)
      const contentTarget=String(request.kind)+'/'+String(request.key)
      if(!report.ok) {
        if(request.action==='write')await record(res,'content-write',contentTarget,report)
        const status=report.code==='REMOTE_CONTENT_BUSY'?409:
          ['REMOTE_CONTENT_DISABLED','REMOTE_SCOPE_DENIED'].includes(report.code)?403:
          ['CONTENT_INVALID_REQUEST','CONTENT_TOO_LARGE'].includes(report.code)?400:
          report.code==='CONTENT_CONFLICT'?409:422
        return send(res,status,{error:report.code})
      }
      if(request.action==='write') {
        reply.step({step:'live',via:report.via})
        const gitResult=await commitMorkahjaContent({
          kind:request.kind, key:request.key, data:request.data,
        },{onCommitted:git=>reply.step({step:'local',git})})
        // The live game already has the edit; report the GitHub step on its own.
        report.git=gitResult
        await record(res,'content-write',contentTarget,report,gitFacts(gitResult))
      }
      states.set(id,{
        state:'disconnected',code:'REMOTE_CONTENT_COMPLETED',
        detail:'Scoped content operation completed; temporary SSH session closed.',
        checkedAt:report.checkedAt,lastSuccessAt:report.checkedAt,
      })
      return reply.send(200,report)
    }
    if (req.method==='POST' && action==='content-image-upload') {
      if(!hasCapability(profile,'ssh:content'))return send(res,403,{error:'CAPABILITY_DENIED'})
      let payload
      try {payload=await body(req,3*1024*1024+4096)}
      catch {return send(res,413,{error:'IMAGE_TOO_LARGE'})}
      const reply=progressReply(req,res)
      const report=await writeMorkahjaImage(profile,payload)
      if(!report.ok) await record(res,'content-image-upload',String(payload?.kind)+'/'+String(payload?.name),report)
      if(!report.ok) return send(res,
        report.code==='IMAGE_WRITE_BUSY'?409:
        ['REMOTE_MODERATION_DISABLED','REMOTE_CONTENT_DISABLED','REMOTE_SCOPE_DENIED'].includes(report.code)?403:
        /^(INVALID_IMAGE_|IMAGE_NOT_WEBP)/.test(report.code)?400:422,{error:report.code})
      reply.step({step:'live',name:report.name,replaced:report.replaced,publicCheck:report.publicCheck})
      await morkahjaImageCache.store(profile,report.kind,report.name,report.bytes).catch(()=>{})
      const git=await commitMorkahjaImage({kind:report.kind,name:report.name,bytes:report.bytes},
        {onCommitted:result=>reply.step({step:'local',git:result})})
      await record(res,'content-image-upload',report.kind+'/'+report.name,report,
        {replaced:report.replaced===true,...gitFacts(git)})
      const {bytes:_bytes,...result}=report
      return reply.send(200,{...result,git,checkedAt:new Date().toISOString()})
    }
    // Restore permanent skill charges through the game's own admin endpoint (D-081).
    if (req.method==='POST' && action==='skill-restore') {
      if(!hasCapability(profile,'ssh:moderation'))return send(res,403,{error:'CAPABILITY_DENIED'})
      let payload
      try {payload=await body(req,1024)}
      catch {return send(res,400,{error:'RESTORE_INVALID_REQUEST'})}
      const result=await restoreSkillCharges(profile,payload)
      if(result.actionLog==='failed')res.actionLogFailed=true
      if(!result.ok)return send(res,
        result.code==='RESTORE_BUSY'?409:result.code==='RESTORE_INVALID_REQUEST'?400:
        result.code==='AVATAR_NOT_FOUND'?404:
        ['REMOTE_MODERATION_DISABLED','REMOTE_SCOPE_DENIED'].includes(result.code)?403:422,
        {error:result.code})
      return send(res,200,result)
    }
    // Whole-database pg_dump through one fixed server command, sent as a download.
    if (req.method==='POST' && action==='database-backup') {
      if(!hasCapability(profile,'ssh:backup'))return send(res,403,{error:'CAPABILITY_DENIED'})
      const report=await backupMorkahjaDatabase(profile)
      await record(res,'database-backup','morkahja',report,{size:report.bytes?.length})
      if(!report.ok)return send(res,
        report.code==='BACKUP_BUSY'?409:
        ['REMOTE_MODERATION_DISABLED','REMOTE_SCOPE_DENIED'].includes(report.code)?403:422,
        {error:report.code})
      res.writeHead(200,{'Content-Type':'application/octet-stream',
        'Content-Disposition':'attachment; filename="'+report.fileName+'"',
        'Content-Length':String(report.bytes.length),
        'X-Backup-Sha256':report.sha256,'X-Backup-At':report.lastBackupAt,
        ...(res.actionLogFailed?{'X-Action-Log':'failed'}:{}),
        'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'})
      return res.end(report.bytes)
    }
    if(req.method==='POST' && action==='content-image-sync') {
      if(!hasCapability(profile,'ssh:content'))return send(res,403,{error:'CAPABILITY_DENIED'})
      return send(res,200,{ok:true,...morkahjaImageCache.ensureSync(profile)})
    }
    if(req.method==='GET' && action==='content-image-status') {
      if(!hasCapability(profile,'ssh:content'))return send(res,403,{error:'CAPABILITY_DENIED'})
      return send(res,200,{ok:true,...morkahjaImageCache.status(profile)})
    }
    if (req.method==='POST' && action==='content-image') {
      if(!hasCapability(profile,'ssh:content'))return send(res,403,{error:'CAPABILITY_DENIED'})
      let request
      try{request=await body(req,512)}
      catch{return send(res,400,{error:'INVALID_IMAGE_REQUEST'})}
      let report=await morkahjaImageCache.readCached(profile,request)
      if(!report.ok && report.code==='IMAGE_UNAVAILABLE' &&
        morkahjaImageCache.status(profile).phase==='idle') {
        morkahjaImageCache.ensureSync(profile)
        report={ok:false,code:'IMAGE_CACHE_PENDING'}
      }
      if(!report.ok)return send(res,
        report.code==='INVALID_IMAGE_REQUEST'?400:
        ['REMOTE_MODERATION_DISABLED','REMOTE_SCOPE_DENIED'].includes(report.code)?403:422,
        {error:report.code})
      return send(res,200,report)
    }
    if (req.method==='GET' && action==='inspect') {
      if (!hasCapability(profile,'local:inspect')) return send(res,403,{error:'CAPABILITY_DENIED'})
      const report=await inspectContent(profile)
      const status=inspectionState(report,states.get(id))
      if (states.get(id)?.state==='connected' && status.state==='available') {
        states.set(id,{...status,state:'connected',code:'LOCAL_READ_ONLY_CONNECTED'})
      } else states.set(id,status)
      return send(res,report.ok?200:422,report)
    }
    if (req.method==='POST' && ['connect','reconnect','disconnect'].includes(action)) {
      if (!hasCapability(profile,'local:connect')) return send(res,409,{error:'ADAPTER_NOT_IMPLEMENTED'})
      if (action==='reconnect' && !states.has(id)) return send(res,409,{error:'NOT_PREVIOUSLY_CHECKED'})
      if (action==='disconnect') {
        const result=disconnectLocal(profile)
        states.set(id,result.status)
        return send(res,200,result)
      }
      const result=await connectLocal(profile,states.get(id))
      if (result.status) states.set(id,result.status)
      return send(res,result.ok?200:422,result)
    }
    return send(res,404,{error:'NOT_FOUND'})
  } catch(error) {
    const message=error instanceof Error ? error.message : 'UNKNOWN'
    const status=error.status===413?413:
      ['INVALID_JSON','INVALID_PROFILE','UNKNOWN_FIELDS'].includes(message)?400:500
    const body={error:status===500?'LOCAL_SERVICE_FAILURE':message}
    // A progress stream already started: finish it with the failure instead.
    if(res.headersSent) return res.end(JSON.stringify({event:'done',status,body:withActionLog(res,body)})+'\n')
    return send(res,status,body)
  }
})
server.on('error',error=>{console.error('Local service could not bind to loopback:',error.code||error.message);process.exitCode=1})
server.listen(PORT,'127.0.0.1',()=>console.log('Local profile service ready on loopback (remote probe disabled by default).'))
const close=()=>{void Promise.allSettled([stopAllSshTunnels(),stopAllContentSsh(),morkahjaImageCache.stop()]).finally(()=>server.close(()=>process.exit(0)))}
process.on('SIGTERM',close)
process.on('SIGINT',close)
