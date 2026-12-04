import {spawn} from 'node:child_process'
import {appendFile,mkdir,readFile} from 'node:fs/promises'
import {homedir,userInfo} from 'node:os'
import {join} from 'node:path'
import {readMorkahjaContentConfig} from './morkahjaContentConfig.mjs'
import {buildContentSshArgs} from './morkahjaContentRunner.mjs'
import {classifySshExitDiagnostic} from './sshTunnel.mjs'
import {listeners,ownedChain,morkahjaRepo} from './morkahjaDevStack.mjs'

// "Restore skill charges" (Morkahja D-081). The game does the restoring through
// POST /game-data/admin/avatars[/:playerId/:avatarId]/restore-skills; this
// module only calls it, with the game's own ADMIN_API_KEY:
// - live: over SSH, through the fixed server command installed by
//   scripts/morkahja-restore-skills-setup.py, which reads the key on the server;
// - local: the dev-stack backend on :3000, whose key (set per start by
//   morkahjaDevStack.mjs) is read from its process environment.
// The key never reaches the browser, the repository or a log.
export const REMOTE_RESTORE_COMMAND='sudo -n -u morkahja /usr/local/sbin/morkahja-restore-skills'
const LOCAL_PORT=3000
const ID=/^[A-Za-z0-9_-]{1,128}$/
let active=false
export const isSkillRestoreActive=()=>active

/** `{target:'live'|'local', playerId, avatarId}` for one avatar, without ids for all. */
export function skillRestoreRequest(value) {
  if(!value||typeof value!=='object'||Array.isArray(value)||!['live','local'].includes(value.target))
    throw new Error('RESTORE_INVALID_REQUEST')
  const keys=Object.keys(value).sort().join(',')
  if(keys==='target')return {target:value.target,scope:'all'}
  if(keys!=='avatarId,playerId,target'||!ID.test(value.playerId??'')||!ID.test(value.avatarId??''))
    throw new Error('RESTORE_INVALID_REQUEST')
  return {target:value.target,scope:'avatar',playerId:value.playerId,avatarId:value.avatarId}
}

export function buildRestoreSshArgs(config,request) {
  const args=buildContentSshArgs(config).slice(0,-1)
  const tail=request.scope==='all'?'all':request.playerId+' '+request.avatarId
  return [...args,REMOTE_RESTORE_COMMAND+' '+tail]
}

const skillShape=s=>s&&typeof s==='object'&&Number.isInteger(s.solutionId)&&
  typeof s.name==='string'&&Number.isInteger(s.charges)&&Number.isInteger(s.maxCharges)

/** Turns the game's HTTP answer into one checked result. */
export function interpretGameAnswer(request,status,body) {
  if(status===401)return {ok:false,code:'GAME_ADMIN_KEY_REJECTED'}
  if(status===503)return {ok:false,code:'GAME_ADMIN_NOT_CONFIGURED'}
  if(request.scope==='all') {
    if(status===200&&body&&['restored','pending','withoutSkills'].every(k=>Number.isInteger(body[k])))
      return {ok:true,restored:body.restored,pending:body.pending,withoutSkills:body.withoutSkills}
  } else {
    if(status===404&&body?.reason==='AVATAR_NOT_FOUND')return {ok:false,code:'AVATAR_NOT_FOUND'}
    if(status===200&&body?.restored===true&&Number.isInteger(body.level)&&
      Array.isArray(body.skills)&&body.skills.length<=64&&body.skills.every(skillShape))
      return {ok:true,restored:true,level:body.level,skills:body.skills.map(s=>({
        solutionId:s.solutionId,name:s.name.slice(0,80),charges:s.charges,maxCharges:s.maxCharges}))}
    if(status===200&&body?.restored===false&&['SKILL_CHOICE_PENDING','NO_LEARNED_SKILLS'].includes(body.reason))
      return {ok:true,restored:false,reason:body.reason,
        level:Number.isInteger(body.level)?body.level:null}
  }
  // An Express 404 without a reason: the game build has no such endpoint yet.
  if(status===404)return {ok:false,code:'GAME_ENDPOINT_MISSING'}
  return {ok:false,code:'GAME_INVALID_RESPONSE'}
}

export function runRestoreSsh(config,request,{start=spawn}={}) {
  return new Promise(resolve=>{
    const child=start('ssh',buildRestoreSshArgs(config,request),{
      shell:false,stdio:['ignore','pipe','pipe'],
      env:{...Object.fromEntries(
        ['PATH','HOME','USER','LOGNAME','LANG','SSH_AUTH_SOCK','XDG_RUNTIME_DIR']
          .filter(k=>typeof process.env[k]==='string').map(k=>[k,process.env[k]])),
      SSH_ASKPASS_REQUIRE:'never',SSH_ASKPASS:'/bin/false'},
    })
    let output='',stderr='',finished=false,timedOut=false
    const timer=setTimeout(()=>{timedOut=true;child.kill('SIGKILL')},150000)
    const done=result=>{if(finished)return;finished=true;clearTimeout(timer);resolve(result)}
    child.on('error',()=>done({ok:false,code:'RESTORE_SSH_FAILED'}))
    child.stdout?.on('data',chunk=>{if(output.length<2*1024*1024)output+=chunk.toString('utf8')})
    child.stderr?.on('data',chunk=>{if(stderr.length<4096)stderr+=chunk.toString('utf8')})
    child.on('close',(code,signal)=>{
      if(timedOut)return done({ok:false,code:'RESTORE_TIMEOUT'})
      if(code!==0||signal) {
        if(/sudo:|morkahja-restore-skills: (?:not found|No such file)/i.test(stderr))
          return done({ok:false,code:'RESTORE_NOT_SET_UP'})
        if(code===255)return done({ok:false,code:classifySshExitDiagnostic(stderr)})
        return done({ok:false,code:'RESTORE_SSH_FAILED'})
      }
      let data
      try{data=JSON.parse(output)}catch{return done({ok:false,code:'RESTORE_INVALID_RESPONSE'})}
      if(data?.ok!==true)return done({ok:false,code:typeof data?.code==='string'&&
        /^(GAME|RESTORE)_[A-Z_]{1,40}$/.test(data.code)?data.code:'RESTORE_INVALID_RESPONSE'})
      if(!Number.isInteger(data.status))return done({ok:false,code:'RESTORE_INVALID_RESPONSE'})
      done({ok:true,status:data.status,body:data.body??null})
    })
  })
}

/** Finds the dev-stack game backend on :3000 and reads its ADMIN_API_KEY. */
export async function localGameKey(deps={}) {
  const repo=morkahjaRepo()
  const pids=(await (deps.listeners||listeners)()).get(LOCAL_PORT)||[]
  if(pids.length===0)return {ok:false,code:'GAME_NOT_RUNNING'}
  for(const pid of pids) {
    if(!await (deps.ownedChain||ownedChain)(pid,repo))return {ok:false,code:'GAME_NOT_FROM_CHECKOUT'}
    try {
      const environ=await (deps.readEnviron||(p=>readFile('/proc/'+p+'/environ')))(pid)
      for(const entry of environ.toString('utf8').split('\0'))
        if(entry.startsWith('ADMIN_API_KEY=')&&entry.length>14)return {ok:true,key:entry.slice(14).trim()}
    }catch{/* try the next */}
  }
  return {ok:false,code:'GAME_ADMIN_KEY_MISSING'}
}

export async function runRestoreLocal(request,deps={}) {
  const found=await localGameKey(deps)
  if(!found.ok)return found
  const path=request.scope==='all'?'/game-data/admin/avatars/restore-skills':
    '/game-data/admin/avatars/'+request.playerId+'/'+request.avatarId+'/restore-skills'
  try {
    const response=await (deps.fetchImpl||fetch)('http://127.0.0.1:'+LOCAL_PORT+path,{
      method:'POST',headers:{Authorization:'Bearer '+found.key},signal:AbortSignal.timeout(120000)})
    let body=null
    try{body=await response.json()}catch{/* not JSON */}
    return {ok:true,status:response.status,body}
  }catch{return {ok:false,code:'GAME_UNREACHABLE'}}
}

export function actionLogPath(env=process.env) {
  return env.BABUNI_ADMIN_ACTION_LOG ||
    join(env.XDG_STATE_HOME||join(homedir(),'.local','state'),'babuni-admin','morkahja-actions.jsonl')
}

/** One JSON line per action: who, when, which avatar (or all), and the outcome. */
export async function logAction(entry,env=process.env) {
  const path=actionLogPath(env)
  await mkdir(join(path,'..'),{recursive:true,mode:0o700})
  await appendFile(path,JSON.stringify(entry)+'\n',{mode:0o600})
}

export async function restoreSkillCharges(profile,value,deps={}) {
  let request
  try{request=skillRestoreRequest(value)}catch(error){return {ok:false,code:error.message}}
  if(active)return {ok:false,code:'RESTORE_BUSY'}
  active=true
  try {
    let answer
    if(request.target==='live') {
      const approved=await (deps.readConfig||readMorkahjaContentConfig)(profile)
      if(!approved.ok)return {ok:false,code:approved.code}
      answer=await (deps.runLive||runRestoreSsh)(approved.config,request)
    } else answer=await (deps.runLocal||runRestoreLocal)(request)
    const result=answer.ok?interpretGameAnswer(request,answer.status,answer.body):answer
    const at=new Date().toISOString()
    const {skills:_skills,...outcome}=result
    await (deps.log||logAction)({at,operator:userInfo().username,action:'restore-skill-charges',
      target:request.target,avatar:request.scope==='all'?'all':request.playerId+'/'+request.avatarId,
      ...outcome}).catch(()=>{})
    return {...result,target:request.target,scope:request.scope,checkedAt:at}
  }catch{return {ok:false,code:'RESTORE_FAILED'}}
  finally{active=false}
}
