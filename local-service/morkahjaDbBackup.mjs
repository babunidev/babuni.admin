import {spawn} from 'node:child_process'
import {createHash} from 'node:crypto'
import {mkdir,readFile,rename,writeFile} from 'node:fs/promises'
import {homedir} from 'node:os'
import {dirname,join} from 'node:path'
import {readMorkahjaContentConfig} from './morkahjaContentConfig.mjs'
import {buildContentSshArgs} from './morkahjaContentRunner.mjs'
import {classifySshExitDiagnostic} from './sshTunnel.mjs'

// One fixed server command, installed by scripts/morkahja-db-backup-setup.py,
// writes `pg_dump --format=custom` of the Morkahja database to stdout. Nothing
// from HTTP reaches the remote command line.
export const REMOTE_BACKUP_COMMAND='sudo -n -u postgres /usr/local/sbin/morkahja-db-backup'
const MAX_BACKUP=512*1024*1024
const TIMEOUT=10*60*1000
let active=false
export const isBackupActive=()=>active

export function buildBackupSshArgs(config) {
  const args=buildContentSshArgs(config)
  return [...args.slice(0,-1),REMOTE_BACKUP_COMMAND]
}

export function backupStatusPath(env=process.env) {
  return env.BABUNI_MORKAHJA_BACKUP_STATUS ||
    join(env.XDG_CONFIG_HOME || join(homedir(),'.config'),'babuni-admin','morkahja-backup-status.json')
}

/** When the last backup was downloaded; no backup contents are kept here. */
export async function readBackupStatus(env=process.env) {
  try {
    const value=JSON.parse(await readFile(backupStatusPath(env),'utf8'))
    if(typeof value?.lastBackupAt!=='string'||Number.isNaN(Date.parse(value.lastBackupAt)))
      return {lastBackupAt:null}
    return {lastBackupAt:value.lastBackupAt,
      size:Number.isInteger(value.size)?value.size:null,
      sha256:typeof value.sha256==='string'&&/^[0-9a-f]{64}$/.test(value.sha256)?value.sha256:null}
  }catch{return {lastBackupAt:null}}
}

async function writeBackupStatus(record,env=process.env) {
  const path=backupStatusPath(env)
  await mkdir(dirname(path),{recursive:true,mode:0o700})
  const temporary=path+'.tmp'
  await writeFile(temporary,JSON.stringify(record)+'\n',{mode:0o600})
  await rename(temporary,path)
}

export function backupFileName(date=new Date()) {
  const p=n=>String(n).padStart(2,'0')
  return 'morkahja-db-'+date.getFullYear()+'-'+p(date.getMonth()+1)+'-'+p(date.getDate())+
    '-'+p(date.getHours())+p(date.getMinutes())+'.dump'
}

export function runBackupSsh(config,{start=spawn,limit=MAX_BACKUP,timeout=TIMEOUT}={}) {
  return new Promise(resolve=>{
    const child=start('ssh',buildBackupSshArgs(config),{
      shell:false,stdio:['ignore','pipe','pipe'],
      env:{...Object.fromEntries(
        ['PATH','HOME','USER','LOGNAME','LANG','SSH_AUTH_SOCK','XDG_RUNTIME_DIR']
          .filter(k=>typeof process.env[k]==='string').map(k=>[k,process.env[k]])),
      SSH_ASKPASS_REQUIRE:'never',SSH_ASKPASS:'/bin/false'},
    })
    const chunks=[]
    let received=0,stderr='',finished=false,timedOut=false,overflow=false
    const timer=setTimeout(()=>{timedOut=true;child.kill('SIGKILL')},timeout)
    const done=result=>{if(finished)return;finished=true;clearTimeout(timer);resolve(result)}
    child.on('error',()=>done({ok:false,code:'BACKUP_SSH_FAILED'}))
    child.stdout?.on('data',chunk=>{
      received+=chunk.length
      if(received>limit){overflow=true;child.kill('SIGKILL');return}
      chunks.push(chunk)
    })
    // Kept in memory only to pick one fixed error code; never returned or logged.
    child.stderr?.on('data',chunk=>{if(stderr.length<4096)stderr+=chunk.toString('utf8')})
    child.on('close',(code,signal)=>{
      if(timedOut)return done({ok:false,code:'BACKUP_TIMEOUT'})
      if(overflow)return done({ok:false,code:'BACKUP_TOO_LARGE'})
      if(code!==0||signal) {
        if(/sudo:|morkahja-db-backup: (?:not found|No such file)/i.test(stderr))
          return done({ok:false,code:'BACKUP_NOT_SET_UP'})
        if(code===255)return done({ok:false,code:classifySshExitDiagnostic(stderr)})
        return done({ok:false,code:'BACKUP_DUMP_FAILED'})
      }
      const bytes=Buffer.concat(chunks)
      // pg_dump custom archives begin with "PGDMP".
      if(bytes.length<5||bytes.toString('ascii',0,5)!=='PGDMP')
        return done({ok:false,code:'BACKUP_INVALID_RESPONSE'})
      done({ok:true,bytes})
    })
  })
}

export async function backupMorkahjaDatabase(profile,deps={}) {
  if(active)return {ok:false,code:'BACKUP_BUSY'}
  active=true
  try {
    const approved=await (deps.readConfig||readMorkahjaContentConfig)(profile)
    if(!approved.ok)return {ok:false,code:approved.code}
    const result=await (deps.run||runBackupSsh)(approved.config)
    if(!result.ok)return result
    const now=(deps.now||(()=>new Date()))()
    const record={lastBackupAt:now.toISOString(),size:result.bytes.length,
      sha256:createHash('sha256').update(result.bytes).digest('hex')}
    await (deps.writeStatus||writeBackupStatus)(record).catch(()=>{})
    return {ok:true,bytes:result.bytes,fileName:backupFileName(now),...record}
  }catch{return {ok:false,code:'BACKUP_FAILED'}}
  finally{active=false}
}
